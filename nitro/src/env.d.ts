// The fetch types the data layer names. NitroUI's runtime has fetch, but its tsconfig leaves out
// the DOM lib, so these come from the fetch it declares.
type RequestInit = NonNullable<Parameters<typeof fetch>[1]>
type Response = Awaited<ReturnType<typeof fetch>>
