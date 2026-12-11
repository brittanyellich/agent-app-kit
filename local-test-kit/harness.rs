// Reuse the upstream suite's real server, account, OAuth and Spaces clients.
#![allow(dead_code)]
macro_rules! suite_only {
    ($($item:item)*) => { $($item)* };
}
mod common;
mod local_at_fixture;
mod oauth;
