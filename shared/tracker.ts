export function trackerKey(platform: string) {
  const id = platform.startsWith('bt:') ? platform.split(':').at(-1)! : platform
  return id === 'showrss-yml' ? 'showrss' : id
}
