import { read, save } from './store.js'

export const reportingMode = () => process.env.GITHUB_ISSUES_TOKEN ? 'automatic' : 'manual'

// A shared limit bounds the number of public issues even across new rooms.
async function takeSlot() {
  const key = 'issues:' + Math.floor(Date.now()/3600000)
  for (let attempt = 0; attempt < 4; attempt++) {
    const previous = await read(key)
    const count = Number(previous)
    if (count >= 10) return false
    if (await save(key,previous,count+1)) return true
  }
  return false
}

// Called only after the room write reserves this winner. Never retry a POST
// on an ambiguous timeout. Offer a draft so the player can check GitHub.
export async function publishIssue(draft) {
  try {
    if (await takeSlot()) {
      const response = await fetch('https://api.github.com/repos/martin0wong/hk-taiwan-mahjong/issues',{
        method:'POST', redirect:'error', signal:AbortSignal.timeout(5000),
        headers:{
          'User-Agent':'hk-taiwan-mahjong',
          Accept:'application/vnd.github+json',
          'Content-Type':'application/json',
          Authorization:'Bearer ' + process.env.GITHUB_ISSUES_TOKEN,
        },
        body:JSON.stringify(draft),
      })
      if (response.status === 201) {
        const {number} = await response.json()
        if (Number.isSafeInteger(number) && number > 0) return number
      }
    }
  } catch {
    // Neither exception details nor upstream response content belongs in a room.
  }
  return 'manual'
}
