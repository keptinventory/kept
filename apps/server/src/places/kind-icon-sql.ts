// The icon of a place's kind where the kind is the account's own (Settings → Place kinds): a kind
// it added, or its copy of a built-in. The app draws the built-in ones itself, so they answer
// null. `alias` is a `public.places` row.
export const kindIconSql = (alias: string) =>
  `(SELECT pk.icon FROM public.place_kinds pk
      JOIN public.locations pl_loc ON pl_loc.owner_account_id = pk.owner_account_id
     WHERE pl_loc.id = ${alias}.location_id AND pk.key = ${alias}.kind_key)`;
