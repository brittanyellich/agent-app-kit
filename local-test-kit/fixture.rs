// Uses vlPDS's conformance clients and the Legal Journey A broker pattern.
use crate::common::{spaces::SpaceClient, Resp, TestServer, J};
use axum::{
    extract::{Request, State},
    http::{header, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::json;
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{
    net::TcpListener,
    sync::{Mutex, OnceCell},
};

const SCOPE: &str = "transition:generic space:*?authority=*&collection=*&action=read&action=create&action=update&action=delete&manage=create&manage=update&manage=delete space:*?authority=*&action=read_self";
const REVOKE: &str = "com.atproto.space.notifyCredentialRevoked";
const MEMBER_POLICY: &str = "com.atproto.simplespace.defs#memberListPolicy";

struct Broker {
    pds: TestServer,
    token: String,
    renewal_interval: Duration,
    leases: Mutex<HashMap<String, Arc<OnceCell<Mutex<Lease>>>>>,
    identities: Mutex<HashMap<String, (String, &'static str)>>,
}

struct Lease {
    actors: HashMap<&'static str, SpaceClient>,
    spaces: HashMap<String, &'static str>,
    credentials: HashMap<(String, String), Vec<String>>,
}

fn reply(status: u16, body: J) -> Response {
    (StatusCode::from_u16(status).unwrap(), Json(body)).into_response()
}

fn invalid(message: &str) -> Response {
    reply(400, json!({"error":"InvalidRequest","message":message}))
}

fn upstream(response: Resp) -> Response {
    let mut out = reply(response.status, response.json);
    if let Some(vary) = response.headers.get(header::VARY) {
        out.headers_mut().insert(header::VARY, vary.clone());
    }
    out
}

fn field<'a>(body: &'a J, name: &str) -> &'a str {
    body[name].as_str().unwrap_or("")
}

async fn authorize(State(state): State<Arc<Broker>>, request: Request, next: Next) -> Response {
    let expected = format!("Bearer {}", state.token);
    if request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        != Some(&expected)
    {
        return reply(401, json!({"error":"Unauthorized"}));
    }
    next.run(request).await
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

async fn lease(State(state): State<Arc<Broker>>, Json(input): Json<J>) -> Response {
    let id = field(&input, "id");
    if !valid_id(id) {
        return invalid("id must be 1–80 ASCII letters, digits, underscores or hyphens");
    }
    let slot = state
        .leases
        .lock()
        .await
        .entry(id.to_owned())
        .or_default()
        .clone();
    let current = slot
        .get_or_init(|| async {
            let mut actors = HashMap::new();
            for role in ["owner", "member", "outsider"] {
                // Use the upstream retrying account helper and regrant via real OAuth.
                let handle = format!("{}.vlpds.test", crate::common::unique_name(role));
                let account = state
                    .pds
                    .create_account_with(&handle, crate::oauth::PASSWORD)
                    .await;
                let actor = SpaceClient::for_account(
                    &state.pds,
                    &account.did,
                    &account.handle,
                    &account.access,
                    SCOPE,
                )
                .await;
                actors.insert(role, actor);
            }
            state.identities.lock().await.extend(
                actors
                    .iter()
                    .map(|(&role, actor)| (actor.did.clone(), (id.to_owned(), role))),
            );
            Mutex::new(Lease {
                actors,
                spaces: HashMap::new(),
                credentials: HashMap::new(),
            })
        })
        .await
        .lock()
        .await;
    let mut result = json!({"id": id});
    for (role, actor) in &current.actors {
        result[*role] =
            json!({"did":actor.did,"handle":actor.handle,"password":crate::oauth::PASSWORD});
    }
    reply(200, result)
}

async fn lease_actor(State(state): State<Arc<Broker>>, Json(input): Json<J>) -> Response {
    let identities = state.identities.lock().await;
    match identities.get(field(&input, "did")) {
        Some((id, role)) => reply(200, json!({"id":id,"role":role})),
        None => reply(404, json!({"error":"LeaseActorNotFound"})),
    }
}

async fn member_flags(
    authority: &SpaceClient,
    space: &str,
    did: &str,
) -> Result<(bool, bool), Resp> {
    let response = authority
        .get(
            "com.atproto.simplespace.listMembers",
            &[("space", space), ("limit", "1000")],
        )
        .await;
    if !response.is_ok() {
        return Err(response);
    }
    let member = response.json["members"]
        .as_array()
        .and_then(|members| members.iter().find(|member| member["did"] == did));
    Ok(member.map_or((false, false), |member| {
        (member["read"] == true, member["write"] == true)
    }))
}

// Called while holding the lease lock, including during refresh token rotation.
async fn renew(actor: &mut SpaceClient, interval: Duration) -> Result<(), &'static str> {
    if actor.granted_at.elapsed() < interval {
        return Ok(());
    }
    let refresh = actor
        .refresh
        .as_deref()
        .ok_or("FixtureRefreshUnavailable")?;
    let scope = format!("atproto {SCOPE}");
    let flow = crate::oauth::Flow::loopback(&scope, &actor.key);
    let response = crate::oauth::refresh(&actor.srv, &flow, refresh, &[]).await;
    if response.status != 200 {
        return Err("FixtureRefreshFailed");
    }
    let tokens = crate::oauth::tokens(&response);
    actor.access = tokens.access;
    actor.refresh = tokens.refresh;
    actor.granted_at = Instant::now();
    Ok(())
}

fn credential_claims(token: &str) -> J {
    let bytes = URL_SAFE_NO_PAD
        .decode(token.split('.').nth(1).expect("vlPDS issued a JWT"))
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

fn credential_expired(token: &str, now: u64) -> bool {
    credential_claims(token)["exp"]
        .as_u64()
        .is_none_or(|expires| expires <= now)
}

async fn space(State(state): State<Arc<Broker>>, Json(input): Json<J>) -> Response {
    let id = field(&input, "id");
    let slot = state.leases.lock().await.get(id).cloned();
    let Some(current) = slot.as_ref().and_then(|slot| slot.get()) else {
        return reply(404, json!({"error":"LeaseNotFound"}));
    };
    let mut lease = current.lock().await;
    let Lease {
        actors,
        spaces,
        credentials,
    } = &mut *lease;
    let role = field(&input, "role");
    let Some((&actor_role, _)) = actors.get_key_value(role) else {
        return invalid("role must be owner, member or outsider");
    };
    let action = field(&input, "action");
    let space = field(&input, "space");
    if action != "create" {
        let Some(&authority) = spaces.get(space) else {
            return reply(404, json!({"error":"SpaceNotInLease"}));
        };
        if matches!(action, "checkMember" | "members" | "remove" | "revoke")
            && actor_role != authority
        {
            return reply(403, json!({"error":"NotSpaceAuthority"}));
        }
        if actor_role != authority && matches!(action, "write" | "put" | "delete") {
            if let Err(error) =
                renew(actors.get_mut(authority).unwrap(), state.renewal_interval).await
            {
                return reply(503, json!({"error":error}));
            }
        }
    }
    let actor = actors.get_mut(actor_role).unwrap();
    if let Err(error) = renew(actor, state.renewal_interval).await {
        return reply(503, json!({"error":error}));
    }
    let actor = &actors[actor_role];
    if action == "create" {
        let read_policy = if input["publicRead"] == true {
            "com.atproto.simplespace.defs#publicPolicy"
        } else {
            MEMBER_POLICY
        };
        let response = actor
            .post(
                "com.atproto.simplespace.createSpace",
                json!({
                    "spaceType":input["spaceType"], "skey":input["skey"],
                    "readPolicy":{"$type":read_policy},
                    "writePolicy":{"$type":MEMBER_POLICY},
                    "appAccess":{"$type":"com.atproto.simplespace.defs#open"}
                }),
            )
            .await;
        if let Some(uri) = response.json["uri"].as_str().filter(|_| response.is_ok()) {
            spaces.insert(uri.to_owned(), actor_role);
        }
        return upstream(response);
    }

    let authority = spaces[space];
    let repo = field(&input, "repo");
    let collection = field(&input, "collection");
    let rkey = field(&input, "rkey");
    let local = |did: &str| actors.values().any(|a| a.did == did);
    let credential_key = (space.to_owned(), role.to_owned());

    let response = match action {
        "checkMember" => {
            let member = field(&input, "member");
            let Some(member) = actors.get(member) else {
                return invalid("member must be a lease role");
            };
            let (read, write) = if member.did == actor.did {
                (true, true)
            } else {
                match member_flags(actor, space, &member.did).await {
                    Ok(flags) => flags,
                    Err(response) => return upstream(response),
                }
            };
            return reply(200, json!({"read":read,"write":write}));
        }
        "members" => {
            let Some(members) = input["members"].as_array() else {
                return invalid("members must be an array");
            };
            if !members.iter().all(|member| {
                local(field(member, "did"))
                    && member["read"].is_boolean()
                    && member["write"].is_boolean()
            }) {
                return invalid("each member must supply a lease DID and read/write booleans");
            }
            for member in members {
                let result = actor.post("com.atproto.simplespace.putMember",
                    json!({"space":space,"did":member["did"],"read":member["read"],"write":member["write"]})).await;
                if !result.is_ok() {
                    return upstream(result);
                }
            }
            return reply(200, json!({"updated":members.len()}));
        }
        "remove" => {
            let Some(dids) = input["dids"].as_array() else {
                return invalid("dids must be an array");
            };
            if !dids.iter().all(|did| did.as_str().is_some_and(local)) {
                return invalid("all DIDs must belong to this lease");
            }
            for did in dids {
                let result = actor
                    .post(
                        "com.atproto.simplespace.removeMember",
                        json!({"space":space,"did":did}),
                    )
                    .await;
                if !result.is_ok() {
                    return upstream(result);
                }
            }
            return reply(200, json!({"removed":dids.len()}));
        }
        "write" | "put" | "delete" => {
            // The protocol accepts author-local staging before authority admission.
            // For app requests, refuse before staging unless the authority grants write.
            if actor_role != authority {
                let (_, can_write) = match member_flags(&actors[authority], space, &actor.did).await
                {
                    Ok(flags) => flags,
                    Err(response) => return upstream(response),
                };
                if !can_write {
                    return reply(403, json!({"error":"SpaceWriteDenied"}));
                }
            }
            let operation = match action {
                "write" => "com.atproto.space.createRecord",
                "put" => "com.atproto.space.putRecord",
                _ => "com.atproto.space.deleteRecord",
            };
            let mut body = json!({"space":space,"repo":actor.did,"collection":collection});
            if !rkey.is_empty() {
                body["rkey"] = json!(rkey);
            }
            if action != "delete" {
                body["record"] = input["record"].clone();
                body["validate"] = json!(false);
            }
            actor.post(operation, body).await
        }
        "read" | "list" => {
            if !local(repo) || collection.is_empty() {
                return invalid("repo must belong to this lease and collection is required");
            }
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_secs();
            let cached = credentials.entry(credential_key).or_default();
            cached.retain(|token| !credential_expired(token, now));
            if cached.is_empty() || input["fresh"] == true {
                let delegation = actor.delegation_token(space).await;
                let Some(token) = delegation.json["token"].as_str() else {
                    return upstream(delegation);
                };
                let issued = actor.exchange(&state.pds.url, space, token).await;
                let Some(credential) = issued.json["credential"].as_str() else {
                    return upstream(issued);
                };
                cached.push(credential.to_owned());
            }
            let mut query = vec![("space", space), ("repo", repo), ("collection", collection)];
            let method = if action == "read" {
                query.push(("rkey", rkey));
                "com.atproto.space.getRecord"
            } else {
                if let Some(cursor) = input["cursor"].as_str() {
                    query.push(("cursor", cursor));
                }
                "com.atproto.space.listRecords"
            };
            actor
                .signed_get(&state.pds.url, method, &query, cached.last().unwrap(), repo)
                .await
        }
        "revoke" => {
            let member = field(&input, "member");
            if !actors.contains_key(member) {
                return invalid("member must be a lease role");
            }
            let jtis: Vec<J> = credentials
                .get(&(space.to_owned(), member.to_owned()))
                .into_iter()
                .flatten()
                .map(|token| credential_claims(token)["jti"].clone())
                .collect();
            if jtis.is_empty() {
                return reply(404, json!({"error":"NoIssuedCredential"}));
            }
            let service = actor
                .get(
                    "com.atproto.server.getServiceAuth",
                    &[("aud", &actor.did), ("lxm", REVOKE)],
                )
                .await;
            let Some(token) = service.json["token"].as_str() else {
                return upstream(service);
            };
            match actor
                .srv
                .http
                .post(format!("{}/xrpc/{REVOKE}", state.pds.url))
                .bearer_auth(token)
                .json(&json!({"space":space,"credentials":jtis}))
                .send()
                .await
            {
                Ok(response) => crate::common::spaces::resp(response).await,
                Err(_) => return reply(502, json!({"error":"PdsUnavailable"})),
            }
        }
        _ => return invalid("unknown space action"),
    };
    upstream(response)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn serve() {
    let pds = TestServer::spawn_lone(|config| {
        config.spaces = true;
        config.plc_url = "http://127.0.0.1:1".into();
    })
    .await;
    let token = std::env::var("AAK_LOCAL_CONTROL").expect("missing broker control token");
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    println!(
        "AAK_READY {}",
        json!({"pds":pds.url,"broker":format!("http://{}", listener.local_addr().unwrap())})
    );
    let state = Arc::new(Broker {
        pds,
        token,
        renewal_interval: Duration::from_secs(
            std::env::var("CRATE_FIXTURE_RENEW_SECS")
                .ok()
                .and_then(|value| value.parse().ok())
                .unwrap_or(600),
        ),
        leases: Mutex::default(),
        identities: Mutex::default(),
    });
    let app = Router::new()
        .route("/lease", post(lease))
        .route("/lease/actor", post(lease_actor))
        .route("/space", post(space))
        .route_layer(middleware::from_fn_with_state(state.clone(), authorize))
        .with_state(state);
    // EOF also shuts down the PDS when its supervisor crashes or is killed.
    let (stop, done) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _ = std::io::copy(&mut std::io::stdin(), &mut std::io::sink());
        let _ = stop.send(());
    });
    tokio::select! {
        result = axum::serve(listener, app) => result.unwrap(),
        _ = done => {}
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn renewal_preserves_space_proof_and_revocation() {
    let pds = TestServer::spawn_lone(|config| {
        config.spaces = true;
        config.plc_url = "http://127.0.0.1:1".into();
    })
    .await;
    let mut owner = SpaceClient::new(&pds, "renewowner", SCOPE).await;
    let mut member = SpaceClient::new(&pds, "renewmember", SCOPE).await;
    let ty = "app.local.fixture.space";
    let collection = "app.local.fixture.note";
    let key = "renewal";
    let space = owner.create_space(ty, key).await;
    owner
        .post(
            "com.atproto.simplespace.putMember",
            json!({"space":space,"did":member.did,"read":true,"write":false}),
        )
        .await
        .ok();
    owner
        .create_record(
            &space,
            collection,
            Some(key),
            json!({"$type":collection,"text":"unchanged"}),
        )
        .await
        .ok();
    let original = member.credential(&space).await;
    let expires = credential_claims(&original)["exp"].as_u64().unwrap();
    assert!(!credential_expired(&original, expires - 1));
    assert!(credential_expired(&original, expires));
    let owner_did = owner.did.clone();
    let query = [
        ("space", space.as_str()),
        ("repo", owner_did.as_str()),
        ("collection", collection),
        ("rkey", key),
    ];
    let path = "com.atproto.space.getRecord";
    let before = member
        .signed_get(&pds.url, path, &query, &original, &owner.did)
        .await
        .ok()["cid"]
        .clone();
    let dpop = member.key.jkt();
    let holder = member.holder.did.clone();
    let mut previous_refresh = member.refresh.clone().unwrap();
    for _ in 0..2 {
        renew(&mut member, Duration::ZERO).await.unwrap();
        assert!(member
            .refresh
            .as_deref()
            .is_some_and(|token| token != previous_refresh));
        assert!(member.key.jkt() == dpop && member.holder.did == holder);
        previous_refresh = member.refresh.clone().unwrap();
    }
    let fresh = member.credential(&space).await;
    let jti = |token: &str| credential_claims(token)["jti"].clone();
    assert_ne!(jti(&original), jti(&fresh));
    for token in [&original, &fresh] {
        assert_eq!(
            member
                .signed_get(&pds.url, path, &query, token, &owner.did)
                .await
                .ok()["cid"],
            before
        );
    }
    renew(&mut owner, Duration::ZERO).await.unwrap();
    owner
        .post(
            "com.atproto.simplespace.removeMember",
            json!({"space":space,"did":member.did}),
        )
        .await
        .ok();
    let service = owner
        .get(
            "com.atproto.server.getServiceAuth",
            &[("aud", &owner.did), ("lxm", REVOKE)],
        )
        .await;
    let response = owner
        .srv
        .http
        .post(format!("{}/xrpc/{REVOKE}", pds.url))
        .bearer_auth(service.ok()["token"].as_str().unwrap())
        .json(&json!({"space":space,"credentials":[jti(&original),jti(&fresh)]}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    renew(&mut member, Duration::ZERO).await.unwrap();
    for token in [&original, &fresh] {
        member
            .signed_get(&pds.url, path, &query, token, &owner.did)
            .await
            .err(401, "CredentialRevoked");
    }
    member
        .try_credential_at(&pds.url, &space, None)
        .await
        .err(400, "UserNotAuthorized");
}
