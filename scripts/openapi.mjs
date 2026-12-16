import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import ts from 'typescript'
import { runnerImport } from 'vite'
import { z } from 'zod'

const { module: api } = await runnerImport('./server/worker.ts', {
  configFile: false,
  envDir: false,
  plugins: [
    {
      name: 'contract-inputs',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/server/worker.ts'))
          return (
            code +
            `
        export { ids, field, track, loginBody }
        export { musicWebCredentials } from './providers/music-web-session'
        export { musicCredentials } from './providers/qqmusic/client'
        export { createMusicPlatformRegistry } from './providers'
      `
          )
      },
    },
  ],
})
const { default: app, track, loginBody, ids, field } = api
const providers = [...api.createMusicPlatformRegistry().keys()]
const sourceId = z.enum(providers)
const quality = track.shape.quality
const schemas = {}
function zSchema(shape) {
  const { $schema, ...schema } = z.toJSONSchema(shape, { io: 'input' })
  return schema
}
function ref(name) {
  return { $ref: '#/components/schemas/' + name }
}
function named(name, shape) {
  schemas[name] = shape
  return ref(name)
}
const array = (items) => ({ type: 'array', items })
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties) })
const string = { type: 'string' }
const boolean = { type: 'boolean' }
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] })

const config = ts.getParsedCommandLineOfConfigFile('server/tsconfig.json', {}, ts.sys)
const program = ts.createProgram(config.fileNames, config.options)
const checker = program.getTypeChecker()
function schemaOf(t) {
  const f = ts.TypeFlags
  if (t.flags & f.String) return string
  if (t.flags & f.Number) return { type: 'number' }
  if (t.flags & f.Boolean) return boolean
  if (t.flags & f.Null) return { type: 'null' }
  if (t.isLiteral()) return { const: t.value }
  if (t.isUnion()) {
    const types = t.types.filter((v) => !(v.flags & f.Undefined))
    if (types.length === 1) return schemaOf(types[0])
    if (types.every((v) => v.isStringLiteral())) return { type: 'string', enum: types.map((v) => v.value).sort() }
    const alternatives = types.filter((v) => !(v.flags & f.BooleanLiteral)).map(schemaOf)
    if (types.some((v) => v.flags & f.BooleanLiteral)) alternatives.push(boolean)
    return alternatives.length === 1 ? alternatives[0] : { anyOf: alternatives }
  }
  if (checker.isArrayType(t)) return array(schemaOf(checker.getTypeArguments(t)[0]))
  const index = t.getStringIndexType()
  if (index) return { type: 'object', additionalProperties: schemaOf(index) }
  if (t.flags & f.Object) {
    const properties = {},
      required = []
    for (const prop of t.getProperties()) {
      const type = checker.getTypeOfSymbol(prop)
      properties[prop.name] = schemaOf(type)
      if (!(prop.flags & ts.SymbolFlags.Optional) && !type.types?.some((v) => v.flags & f.Undefined))
        required.push(prop.name)
    }
    return { type: 'object', properties, required }
  }
  throw new Error('Unsupported public type ' + checker.typeToString(t))
}
function exported(file, name) {
  const source = program.getSourceFile('server/' + file + '.ts')
  const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(source)).find((s) => s.name === name)
  assert(symbol, 'Unknown export ' + name)
  return symbol
}
function port(name) {
  return named(name, schemaOf(checker.getDeclaredTypeOfSymbol(exported('providers/ports', name))))
}
function result(file, name) {
  const signature = checker.getTypeOfSymbol(exported(file, name)).getCallSignatures()[0]
  return schemaOf(checker.getAwaitedType(signature.getReturnType()))
}
const account = port('ConnectedMusicAccount')
const challenge = port('ConnectorAuthChallenge')
const playlist = port('ImportedMusicPlaylist')
const libraryTrack = port('ImportedMusicTrack')
const release = port('ImportedMusicRelease')
const availability = port('MusicTrackAvailabilityResult')
const interruption = port('MusicAvailabilityInterruption')
const resource = named('ResolvedTrack', result('tracks', 'resolve'))
const sources = named('Sources', object({ sources: result('sources', 'sources') }))
const results = named('SearchResults', object({ items: result('tracks', 'find') }))
const request = named('TrackRequest', zSchema(track))
const credentials = named('ProviderCredentials', {
  description:
    'Use the provider’s existing account export over TLS only. NetEase accepts cookie strings, QQ Music accepts musicId and musicKey, and Kuwo accepts its web session.',
  writeOnly: true,
  oneOf: [zSchema(z.array(z.string())), zSchema(api.musicCredentials), zSchema(api.musicWebCredentials)],
})
const authInput = named('LoginRequest', zSchema(loginBody))
const transition = named('LoginResult', {
  oneOf: [
    {
      ...object({ status: { const: 'pending' }, state: string, challenge, url: string }),
      required: ['status', 'state', 'challenge'],
    },
    object({ status: { const: 'connected' }, account }),
    object({ status: { enum: ['expired', 'failed'] } }),
  ],
})

const error = named('Error', { type: 'object', required: ['error'], properties: { error: string, availability } })
const client = [{ clientKey: [] }, { queryKey: [] }, { bridgeKey: [] }]

const bridge = [{ bridgeKey: [] }]
const securitySchemes = {
  clientKey: { type: 'http', scheme: 'bearer', description: 'Client key issued by the owner.' },
  queryKey: {
    type: 'apiKey',
    in: 'query',
    name: 'apikey',
    description: 'Client key for Torznab compatibility. Prefer the Authorization header.',
  },
  bridgeKey: {
    type: 'http',
    scheme: 'bearer',
    description: 'Privileged service credential. Required for account import and sign-in on service endpoints.',
  },
}
const requestHeaders = { 'Request-Id': { schema: string, description: 'Server request identifier.' } }
const json = (schema) => ({ 'application/json': { schema } })
const reply = (description, content, headers = {}) => ({
  description,
  headers: { ...requestHeaders, ...headers },
  content,
})
const response = (schema) => reply('Successful response', json(schema))
const failures = {
  400: 'Malformed input or invalid argument',
  401: 'Missing or invalid credentials or signed token',
  403: 'Insufficient authority or wrong Origin',
  404: 'Unknown provider or unavailable operation',
  409: 'Provider rejected the account or cannot supply a complete recording',
  410: 'Expired download or replaced account',
  413: 'Body exceeds 256 KiB',
  416: 'Range not satisfiable',
  502: 'Upstream failure',
  503: 'Missing service configuration',
}
const errorResponses = Object.fromEntries(
  Object.entries(failures).map(([status, message]) => [
    `Error${status}`,
    status === '413' ? { description: message, content: json(error) } : reply(message, json(error)),
  ]),
)
const paths = {}
const parameter = (name, location, schema, required = true) => ({ name, in: location, schema, required })
const query = (name, schema = string, required = false) => parameter(name, 'query', schema, required)
const searches = ['artist', 'album', 'q', 'track'].map((k) => query(k)).concat(query('quality', zSchema(quality)))
const searchDescription =
  'Supply artist, album, q or track. Joined terms must contain 1–160 characters. A numeric NetEase ID or netease:track:<id> by itself performs exact lookup. Signed audio links expire after 15 minutes.'
function add(method, path, operationId, summary, security, options) {
  const { tag = 'Music', description, body, output, success, parameters = [], errors = [], extra = {} } = options
  const inputs = [...parameters]
  if (path.includes('{id}'))
    inputs.unshift(parameter('id', 'path', zSchema(sourceId)))
  const statuses = new Set([...errors, 502])
  if (security.length) statuses.add(401)

  if (body) {
    statuses.add(400)
    statuses.add(413)
  }
  if (path.startsWith('/v1/{id}/')) statuses.add(404)
  const responses = success ? { ...success } : { 200: response(output) }
  for (const status of statuses) responses[status] = { $ref: '#/components/responses/Error' + status }
  Object.assign(responses, extra)
  const item = (paths[path] ??= {})
  assert(!item[method], method + ' ' + path)
  item[method] = {
    operationId,
    deprecated: path.startsWith('/v1/') || undefined,
    summary,
    tags: [tag],
    description,
    security,
    parameters: inputs,
    requestBody: body ? { required: true, content: json(body) } : undefined,
    responses,
  }
}

add('get', '/api', 'getFeed', 'Discover capabilities or search for recordings', client, {
  tag: 'Torznab',
  description:
    't=caps returns capabilities. t=music and t=search return RSS audio enclosures for HTTP clients. ' +
    searchDescription,
  parameters: [query('t', zSchema(z.enum(['caps', 'music', 'search'])), true), ...searches],
  success: {
    200: reply('Capabilities or RSS feed', {
      'application/xml': { schema: string },
      'application/rss+xml': { schema: string },
    }),
  },
  errors: [400, 503],
})
const audio = { 'audio/*': {}, 'application/octet-stream': {} }
const downloadHeaders = {
  'Content-Disposition': { schema: string },
  'Content-Length': { schema: { type: 'integer' } },
  'Accept-Ranges': { schema: string },
}
add('get', '/dl/{token}', 'getAudio', 'Fetch a signed full recording', [], {
  tag: 'Delivery',
  description:
    'The opaque path token authorizes the request. Keep the complete URL private. No additional key is required. Reissue after 15 minutes or a source connection change.',
  parameters: [parameter('token', 'path', string), parameter('Range', 'header', string, false)],
  success: {
    200: reply('Complete recording', audio, downloadHeaders),
    206: reply('Byte range', audio, { ...downloadHeaders, 'Content-Range': { schema: string } }),
  },
  errors: [401, 404, 409, 410, 416],
})
add('get', '/v1/sources', 'listSources', 'Inspect configured providers and supported features', client, {
  output: sources,
})
add('get', '/v1/search', 'listRecordings', 'Search NetEase recordings', client, {
  parameters: searches,
  description: searchDescription,
  output: results,
  errors: [400, 503],
})
function rpc(op, operationId, summary, body, output, description, access = client) {
  add('post', '/v1/{id}/' + op, operationId, summary, access, {
    description,
    body,
    output,
    errors: access === bridge ? [403, 409, 503] : [409, 503],
  })
}
rpc(
  'import',
  'createAccountImport',
  'Import a provider account once',
  { ...object({ account: credentials, proxy: { ...nullable(string), writeOnly: true } }), required: ['account'] },
  object({ account: nullable(account) }),
  'The service key is required. An existing connection is returned unchanged. Optional proxy applies only to QQ Music.',
  bridge,
)
rpc(
  'auth',
  'createProviderLogin',
  'Begin or continue a provider sign-in',
  authInput,
  transition,
  'Send {"method":"qr"} to start. Keep the opaque state confidential. Use the latest state with action poll for QR or the form action and input for a form. Stop on expired, failed or connected.',
  bridge,
)
rpc(
  'resolve',
  'createDownload',
  'Resolve an authorized full recording',
  request,
  resource,
  'Use a provider track ID and requested quality. The returned quality can differ. Fetch the signed URL within 15 minutes. Credentials stay on the service.',
)
rpc(
  'account',
  'getAccount',
  'Read the connected profile',
  object({}),
  nullable(account),
  'Send an empty JSON object. The result may be null.',
)
rpc(
  'membership',
  'getMembershipExpiry',
  'Check whether membership has expired',
  object({}),
  boolean,
  'True indicates expiry. False is also returned for providers without this check.',
)
rpc(
  'profiles',
  'listProfiles',
  'Find public profiles',
  zSchema(z.object({ input: field })),
  array(account),
  'Requires the profiles capability.',
)
rpc('playlists', 'listPlaylists', 'List playlists by profile', zSchema(z.object({ profileId: field })), array(playlist))
rpc(
  'tracks',
  'listPlaylistTracks',
  'List playlist recordings',
  zSchema(z.object({ playlistId: field })),
  array(libraryTrack),
)
rpc('releases', 'listReleases', 'Read release details', zSchema(z.object({ releaseIds: ids })), array(release))
rpc(
  'availability',
  'getAvailability',
  'Check which tracks are available',
  zSchema(z.object({ trackIds: ids })),
  object({ results: { type: 'object', additionalProperties: availability }, interrupted: nullable(interruption) }),
  'Results are keyed by provider track ID. When a batch is interrupted, data can be partial.',
)

const operations = new Set()
function walk(node) {
  if (ts.isCaseClause(node) && ts.isStringLiteral(node.expression) && node.parent.parent.expression.getText() === 'op')
    operations.add(node.expression.text)
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    node.left.getText() === 'op' &&
    ts.isStringLiteral(node.right)
  )
    operations.add(node.right.text)
  ts.forEachChild(node, walk)
}
walk(program.getSourceFile('server/worker.ts'))
const actual = app.routes
  .filter((r) => r.method !== 'ALL' && !['/admin/','/auth/','/health'].some(prefix=>r.path.startsWith(prefix)))
  .flatMap(({ method, path }) => {
    const route = method + ' ' + path.replace(/:(\w+)/g, '{$1}')
    return route.endsWith('/{op}') ? [...operations].map((op) => route.replace('{op}', op)) : [route]
  })
const documented = Object.entries(paths).flatMap(([path, item]) =>
  Object.keys(item).map((method) => method.toUpperCase() + ' ' + path),
)
assert.deepEqual(actual.sort(), documented.sort(), 'Document every registered route and service operation')
assert.deepEqual(documented.sort(),["GET /api", "GET /dl/{token}", "GET /v1/search", "GET /v1/sources", "POST /v1/{id}/account", "POST /v1/{id}/auth", "POST /v1/{id}/availability", "POST /v1/{id}/import", "POST /v1/{id}/membership", "POST /v1/{id}/playlists", "POST /v1/{id}/profiles", "POST /v1/{id}/releases", "POST /v1/{id}/resolve", "POST /v1/{id}/tracks"],'New operations require the stable resource contract')
const contract = {
  openapi: '3.1.0',
  info: { title: 'Music index service', version: '1.0.0' },
  paths,
  components: { securitySchemes, schemas, responses: errorResponses },
}
writeFileSync(process.argv[2] ?? 'docs/index-protocol.json', JSON.stringify(contract, null, 2) + '\n')