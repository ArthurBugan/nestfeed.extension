import type { PlasmoCSConfig } from "plasmo"
import { relayMessage } from "@plasmohq/messaging"


export const config: PlasmoCSConfig = {
  matches: ["https://nestfeed.app/*", "https://www.youtube.com/*", "https://youtube.com/*"]
}

relayMessage({
  name: "save-auth" as never
})

const flag = document.createElement('div');
flag.id = 'groupify-flag';
flag.style.display = 'none';
document.body.appendChild(flag);