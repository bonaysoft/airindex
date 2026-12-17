export const FileList = categories({
  5070: ['Anime'],
  4000: ['Apps', 'Games PC', 'Linux', 'Mobile'],
  7000: ['Books', 'Docs'],
  5000: ['Cartoons', 'K-Drama', 'RO Dubbed', 'Sport'],
  8000: ['Courses', 'Various'],
  3000: ['FLAC', 'Music', 'Videoclips'],
  1000: ['Games Console'],
  6000: ['Games XXX', 'XXX'],
  2000: [
    'Movies 3D',
    'Movies 4K Blu-Ray',
    'Movies Blu-Ray',
    'Movies DVD',
    'Movies DVD-RO',
    'Movies HD-RO',
    'RO Dubbed',
  ],
  2045: ['Movies 4K'],
  2040: ['Movies HD'],
  2030: ['Movies SD'],
  5045: ['TV-Series 4K'],
  5040: ['TV-Series HD'],
  5030: ['TV-Series SD'],
})
export const HDBitsApi = categories({ 2000: [1], 5000: [2, 3, 5], 3000: [4, 6], 6000: [7], 8000: [8] })
export const MTeamTp = categories({
  2030: [401],
  2040: [419, 439],
  2000: [420, 421, 451],
  5030: [403, 435],
  5040: [402, 438],
  5000: [404, 407],
  3000: [434, 406],
  4000: [423, 422],
  1000: [448],
  5070: [405, 453],
  7020: [427],
  3030: [442],
  8000: [409],
  6000: [410, 424, 437, 431, 429, 430, 426, 432, 436, 440, 425, 433, 411, 412, 413],
})
export const MyAnonamouse = categories({
  3030: [
    13, 15, 16, 39, 49, 50, 83, 51, 97, 40, 41, 106, 42, 52, 98, 54, 55, 43, 99, 84, 44, 56, 45, 57, 85, 87, 119, 88,
    58, 59, 46, 47, 53, 89, 100, 108, 48, 111, 19, 20, 24, 126, 22, 113, 114, 17, 26, 27, 30, 31, 127, 130, 128, 132,
  ],
  7020: [
    14, 60, 71, 72, 90, 73, 101, 62, 63, 107, 64, 74, 102, 76, 77, 65, 103, 115, 91, 66, 78, 67, 92, 118, 94, 120, 95,
    81, 82, 68, 69, 75, 96, 104, 109, 70, 112,
  ],
  7000: [61, 79, 80],
})
export const SceneHD = categories({
  2045: [2],
  2040: [1, 4],
  2000: [8, 22, 16],
  5045: [6],
  5040: [5, 7],
  6000: [10],
  3000: [13],
  8000: [9],
})
export const SpeedCD = categories({
  2000: [1, 42, 32, 47, 28, 48, 40, 56],
  2040: [43],
  5000: [50, 41, 55, 57],
  5040: [52, 49],
  5030: [53, 2],
  5070: [30],
  4000: [25, 46, 24, 51],
  1000: [39, 45, 35, 33],
  7000: [54, 27],
  3000: [26, 3, 44, 29],
})
export const RevoPeers = categories({
  5070: [23],
  4000: [2, 1, 4, 34],
  3030: [22],
  7020: [36],
  1000: [40, 16, 39, 35],
  2045: [51],
  2000: [10, 20, 44],
  2040: [12, 11],
  2030: [19],
  3000: [6, 8, 46, 29],
  5000: [21, 43, 45],
  5045: [70],
  5040: [42, 52],
  5030: [41, 7],
  6000: [9, 49, 47, 48],
})
export const TorrentSyndikat = categories({
  4000: [2, 13, 4, 6, 50, 51, 52, 5],
  1000: [8, 7, 32],
  2045: [42],
  2040: [9, 20],
  2030: [10],
  5045: [43, 44],
  5040: [53, 54, 55, 56],
  5030: [15, 27],
  5000: [30, 36, 57, 49],
  3000: [24, 25, 35, 33],
  3030: [18],
  7000: [17, 47],
  8000: [39, 48],
  2000: [37],
})
function categories(groups: Record<number, (string | number)[]>) {
  const codes = new Map<string, number[]>()
  for (const [code, ids] of Object.entries(groups))
    for (const id of ids) {
      const key = String(id).toLowerCase()
      codes.set(key, [...(codes.get(key) ?? []), Number(code)])
    }
  return {
    categories: Object.keys(groups).map(Number),
    map(value: unknown) {
      const code = codes.get(String(value).toLowerCase())
      return code ?? []
    },
  }
}
