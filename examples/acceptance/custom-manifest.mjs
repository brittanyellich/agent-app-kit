import { checkRecord, denied, success } from './kit-client.mjs';

const collection = 'app.example.garden.journal';
const rkey = '3mbyjror2u222';

export default [
  {
    id: 'garden-journal',
    async wire({ actors, create, write, read }) {
      const space = await create('app.example.garden.notebook');
      const value = { $type: collection, text: 'First tomato flower' };
      const written = await success(
        write(space, 'owner', collection, rkey, value),
      );
      const stored = await success(
        read(space, 'owner', 'owner', collection, rkey),
      );
      checkRecord(
        stored,
        written,
        value,
        actors.owner.did,
        collection,
        rkey,
        space,
      );
      await denied(read(space, 'outsider', 'owner', collection, rkey));
    },
  },
];
