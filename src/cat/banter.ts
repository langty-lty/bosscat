import { isCustomCharacterId, type AgentState, type BuiltInCharacterId, type CharacterId } from "../types/agent";
import type { Language } from "../i18n";

type Mood = "idle" | "coding" | "error" | "done" | "pet";
type Lines = Record<Mood, readonly (readonly [string, string])[]>;
export interface CatReaction { text: string; until: number; pettedUntil?: number; pet?: boolean }

const lines: Record<BuiltInCharacterId, Lines> = {
  "overtime-cat": {
    idle: [["咖啡续命中…", "Coffee is my runtime."], ["工位长出猫了", "Desk cat, reporting in."]],
    coding: [["键盘冒火，加薪吗？", "Fast paws. Slow payday."], ["这 Bug 不是我写的", "That bug wasn't mine."]],
    error: [["这 Bug 不是我写的", "That bug wasn't mine."]],
    done: [["下班！谁也别拦我", "Clock out. Paws off."]],
    pet: [["摸头加薪吗？", "Head pats count as a raise?"], ["再摸就不加班了", "One pat, one less overtime."]],
  },
  "milk-dragon": {
    idle: [["我是奶龙我怕谁", "Milk dragon fears no bug."], ["先炫一口小蛋糕", "Cake before code."]],
    coding: [["别催了在写了!", "I'm typing, stop poking!"]],
    error: [["代码把奶龙绕晕了", "Dragon.exe got dizzy."]],
    done: [["奶龙出马，拿下！", "Dragon wins. Cake time!"]],
    pet: [["嘿嘿好痒~", "Hehe, that tickles~"]],
  },
  doubao: {
    idle: [["我在思考人生", "Pondering life & soymilk."], ["豆奶今天也很圆", "Sweet soymilk, sharp mind."]],
    coding: [["小手忙，脑袋更忙", "Tiny hands, big thoughts."]],
    error: [["脑袋里打了个结", "My thoughts got tangled."]],
    done: [["包好了，请签收！", "All wrapped. Bun voyage!"]],
    pet: [["波波头不能乱!", "Careful with the bob!"]],
  },
  lobster: {
    idle: [["钳住一会儿的悠闲", "Claws on a coffee break."], ["两只钳子都带薪", "Both claws on payroll."]],
    coding: [["大钳子咔哒狂敲!", "Clack clack, big claws!"]],
    error: [["钳子夹到 Bug 了", "Caught a bug in my claw."]],
    done: [["钳钳搞定！", "Clawsome. Shipped it!"]],
    pet: [["钳子给你比个心", "A claw heart, just for you."]],
  },
  whale: {
    idle: [["深海信号满格哦", "Full bars under the sea."], ["主人，要续杯吗？", "Another cup, master?"]],
    coding: [["主人，代码端上来了~", "Your code is served~"]],
    error: [["暗流里藏了只 Bug", "A bug in the undertow."]],
    done: [["交付如潮水般准时", "Delivered with the tide."]],
    pet: [["摸头会脸红的…", "Head pats make me blush…"]],
  },
  "cyber-cat": {
    idle: [["赛博猫也要晒太阳", "Solar charging my paws."], ["待机也是一种修行", "Zen mode: purr enabled."]],
    coding: [["爪速已超频", "Paws overclocked."]],
    error: [["喵？防火墙漏风了", "Meow? Firewall draft?"]],
    done: [["提交成功，猫猫隐身", "Pushed. Going incognito."]],
    pet: [["心动协议已握手", "Purr protocol connected."]],
  },
  "gpt-girl": {
    idle: [["翅膀充电，灵感待机", "Wings charging. Ideas next."], ["龙角收到新点子啦", "My horns caught an idea."]],
    coding: [["展开翅膀赶进度", "Wings out, code on."]],
    error: [["龙角天线短路了", "Horn antenna shorted."]],
    done: [["羽翼签收，准时送达", "Wing delivery complete."]],
    pet: [["龙角也想被夸夸", "My horns like praise too."]],
  },
  "claude-girl": {
    idle: [["先喝茶，再写一章", "Tea first, next chapter."], ["蝴蝶结里藏着灵感", "Ideas tucked in my bow."]],
    coding: [["代码也要有文采", "A little prose in code."]],
    error: [["这段得重新斟酌", "Time for a careful edit."]],
    done: [["落笔，奉上最终稿", "The final draft is yours."]],
    pet: [["蝴蝶结都害羞了", "Even my bow is blushing."]],
  },
  "gemini-girl": {
    idle: [["猫耳正在接收星光", "Cat ears tuned to starlight."], ["尾巴先去宇宙摸鱼", "Tail on a cosmic break."]],
    coding: [["双子星一起开工", "Twin stars, double the code."]],
    error: [["星图里混进了 Bug", "A bug in my star chart."]],
    done: [["星光级交付！", "A stellar delivery!"]],
    pet: [["猫耳会发光的哦", "My ears glow for head pats."]],
  },
  "grok-girl": {
    idle: [["王冠戴稳，先吃瓜", "Crown on. Popcorn ready."], ["小恶魔也要午休", "Even devils need naps."]],
    coding: [["小恶魔接管键盘", "Devil at the keyboard."]],
    error: [["这 Bug 有点叛逆", "This bug has attitude."]],
    done: [["赢了，王冠别掉！", "Won it. Crown still on!"]],
    pet: [["哼，只准再摸一下", "Hmph. Just one more pat."]],
  },
  "glm-girl": {
    idle: [["狼耳值班，安心摸鱼", "Wolf ears on watch."], ["尾巴在偷偷摇哦", "My tail's secretly wagging."]],
    coding: [["狼系学霸开始答题", "Wolf scholar on the case."]],
    error: [["错题本又多一页", "One more page of mistakes."]],
    done: [["满分交卷，嗷呜！", "Full marks. Awooo!"]],
    pet: [["尾巴藏不住开心了", "My tail gives me away."]],
  },
  "qwen-girl": {
    idle: [["折扇轻摇，灵感自来", "Fan sways, ideas arrive."], ["云间偷得半日闲", "A little cloud-side rest."]],
    coding: [["云纹袖下敲出千行", "A thousand lines in silk."]],
    error: [["千行里寻它千百度", "Seeking one bug in a crowd."]],
    done: [["折扇一收，成了！", "Fan closed. Work complete."]],
    pet: [["别碰乱我的发髻呀", "Mind the little hair bun."]],
  },
  "kimi-girl": {
    idle: [["月光正好，眯一会儿", "Moon's out. Tiny nap."], ["星星替我看进度", "Stars are watching progress."]],
    coding: [["借一束月光写代码", "Coding by moonlight."]],
    error: [["月亮也有小缺口", "Even the moon has a bug."]],
    done: [["月色已替你签收", "Signed off by moonlight."]],
    pet: [["心里落了一颗星星", "A star fell into my heart."]],
  },
  "ernie-girl": {
    idle: [["竹影摇窗，容我发呆", "Daydreaming in bamboo shade."], ["墨还没干，先歇歇", "Rest while the ink dries."]],
    coding: [["提笔写就万行春风", "Spring breeze in every line."]],
    error: [["墨点点错地方啦", "An ink blot out of place."]],
    done: [["收笔，山水已成", "Brush down. Landscape done."]],
    pet: [["竹叶簪都摇开心了", "My bamboo pin dances too."]],
  },
};

function pick(character: CharacterId, mood: Mood, language: Language, seed: number) {
  if (isCustomCharacterId(character)) {
    const custom: Record<Mood, readonly [string, string]> = { idle: ["今天也陪你上班！", "Your desk buddy is here!"], coding: ["小手开工啦！", "Tiny paws, big plans!"], error: ["别急，我们一起修好它", "We'll fix this together."], done: ["击掌，下班啦！", "High five! All done!"], pet: ["喜欢你摸摸，继续嘛 ♥", "More head pats, please ♥"] };
    return custom[mood][language === "zh-CN" ? 0 : 1];
  }
  const choices = lines[character][mood];
  return choices[(seed >>> 0) % choices.length][language === "zh-CN" ? 0 : 1];
}

export function pickBanterLine(character: CharacterId, state: AgentState, language: Language, seed: number) {
  if (state === "waiting") return "";
  return pick(character, state === "thinking" || state === "tool" ? "coding" : state, language, seed);
}

export function pickPetLine(character: CharacterId, language: Language, seed: number) {
  return pick(character, "pet", language, seed);
}

export function pickCrewTheaterReaction(
  sessions: readonly { id: string; name: string; state: AgentState }[],
  previousStates: ReadonlyMap<string, AgentState>,
  language: Language,
  seed = 0,
): { sessionId: string; text: string } | undefined {
  const crew = sessions.filter((session) => session.id !== "bosscat-idle");
  if (crew.length < 2) return undefined;
  const shortName = (name: string) => Array.from(name).slice(0, 14).join("");
  for (const session of crew) {
    const previous = previousStates.get(session.id);
    if (previous === undefined || previous === session.state) continue;
    if (session.state === "done") {
      const peer = crew.find((other) => other.id !== session.id && ["coding", "tool", "thinking"].includes(other.state));
      if (peer) {
        const name = shortName(peer.name);
        const lines = language === "zh-CN" ? [`我收工啦，${name} 加油~`, `${name} 还在忙？先喝口茶~`] : [`Done! Keep going, ${name}~`, `Still grinding, ${name}? Tea time~`];
        return { sessionId: session.id, text: lines[Math.abs(Number.isFinite(seed) ? Math.floor(seed) : 0) % lines.length] };
      }
    }
    if (session.state === "error") {
      const peer = crew.find((other) => other.id !== session.id && ["idle", "done"].includes(other.state));
      if (peer) return { sessionId: peer.id, text: language === "zh-CN" ? `${shortName(session.name)} 冒烟啦，老板快看看！` : `Uh oh, ${shortName(session.name)} hit a snag!` };
    }
  }
  return undefined;
}

export const SPEND_MILESTONES_USD = [5, 15, 30, 50] as const;
export function pickSpendMilestoneLine(todayCostUsd: number, highestWarnedUsd: number, language: Language): { milestone: number; text: string } | undefined {
  if (!Number.isFinite(todayCostUsd) || !Number.isFinite(highestWarnedUsd)) return undefined;
  const milestone = [...SPEND_MILESTONES_USD].reverse().find((value) => value <= todayCostUsd && value > highestWarnedUsd);
  if (milestone === undefined) return undefined;
  return { milestone, text: language === "zh-CN" ? `今日算力破 $${milestone}，老板大气！💸` : `$${milestone} in tokens today—boss is balling! 💸` };
}
