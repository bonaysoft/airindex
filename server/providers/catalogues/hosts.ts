export const origins = {
  soundcloud: { host: 'api.soundcloud.com', media: ['cf-media.sndcdn.com', 'cf-media.sndcdn.net'] },
  audius: { host: 'api.audius.co', media: ['v.monophonic.digital', 'audius.co', 'audius.org'] },
  jamendo: { host: 'api.jamendo.com', media: ['storage.jamendo.com', 'mp3d.jamendo.com'] },
  ccmixter: { host: 'ccmixter.org', media: [] },
  fma: { host: 'freemusicarchive.org', media: ['files.freemusicarchive.org'] },
  wikimediacommons: { host: 'commons.wikimedia.org', media: ['upload.wikimedia.org'] },
  opengameart: { host: 'opengameart.org', media: [] },
}
export const catalogueHosts = Object.values(origins).flatMap((o) => [o.host, ...('media' in o ? o.media : [])])
