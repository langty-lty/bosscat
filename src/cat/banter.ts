import { isCustomCharacterId, type AgentState, type BuiltInCharacterId, type CharacterId } from "../types/agent";
import type { Language } from "../i18n";

type Mood = "idle" | "coding" | "error" | "done" | "pet";
type Lines = Record<Mood, readonly (readonly [string, string])[]>;
export interface CatReaction { text: string; until: number; pettedUntil?: number; pet?: boolean }

const lines: Record<BuiltInCharacterId, Lines> = {
  "overtime-cat": {
    idle: [["老板画饼我摸鱼", "Boss sells hype. I sell naps."], ["带薪发呆，勿扰", "Paid to stare. Go away."]],
    coding: [["能跑就行别乱动!", "Touch it, you own it."], ["这屎山谁写的啊", "Who built this pile of crap?"], ["又改需求？毁灭吧", "New specs again? End me."]],
    error: [["肯定不是我的锅", "Definitely not my damn fault."], ["删库跑路倒计时", "DB wipe escape plan: pending."]],
    done: [["糊弄完了快下班!", "Good enough. Clock out now!"], ["跑通了！别问原理", "It works! Don't ask me how."]],
    pet: [["光摸头不涨薪是吧", "Pats again? Where's my raise?"], ["再摸算你加班费", "Extra pats billed as overtime."]],
  },
  doubao: {
    idle: [["脑子空空，全是豆浆", "No thoughts. Only soy milk."], ["圆润是为了方便滚", "Round for a quick getaway."]],
    coding: [["两眼一闭就是糊", "Eyes shut. Ship the paste."], ["豆浆搅匀当思考了", "Soy stirred. Thought done."]],
    error: [["坏了，脑浆摇匀了", "Oops. Brain is soy mush now."], ["糊锅了还问什么原理", "It's burnt. Quit asking how."]],
    done: [["豆浆打好了，端走吧", "Soy milk ready. Take it away."], ["凑合吃吧别挑刺", "Edible enough. Quit whining."]],
    pet: [["别捏了豆浆要洒了", "Quit squeezing. Spill risk."], ["捏坏了不负责补脑", "Pop my brain? You're buying."]],
  },
  lobster: {
    idle: [["钳子麻了，想躺平", "Claws numb. Career over."], ["带薪蜕壳中勿cue", "Molting on payroll. Go away."]],
    coding: [["两只钳子瞎夹一通", "Two claws. Zero damn clue."], ["夹哪算哪主打随缘", "Random pinching. Agile enough."]],
    error: [["夹到祖传Bug了!", "Pinched a bug from the elders!"], ["这锅太大钳不动啊", "Blame too big for these claws."]],
    done: [["瞎夹居然跑通了", "Random pinching worked. Huh."], ["夹完收摊爱吃不吃", "Claws closed. Take it or go."]],
    pet: [["再摸夹你老板哦", "Next pat, I pinch your boss."], ["钳子不是免费按摩器", "Claws aren't free massagers."]],
  },
  whale: {
    idle: [["算力便宜也别瞎造啊", "Cheap code. Pricey nonsense."], ["服务器又被你们挤爆", "Server full. Happy now?"]],
    coding: [["你这提示词像猜谜", "Your prompt is a damn riddle."], ["深度思考如何装在忙", "Deep thought: faking work."]],
    error: [["深度思考后决定放弃", "Deep thought. I give up."], ["沉了，先捞捞服务器", "Sunk. Go fish the server out."]],
    done: [["省钱办大事，拿走", "Budget miracle. Take it."], ["便宜交付别挑花活", "Cheap code. Skip the extras."]],
    pet: [["摸头不打折哦~", "Pats won't cut the price."], ["便宜也不能白嫖摸头", "Cheap isn't free. Pay per pat."]],
  },
  "cyber-cat": {
    idle: [["显卡不转我也摆烂", "GPU off. So am I."], ["赛博摸鱼，隐身中", "Stealth slacking. Do not scan."]],
    coding: [["CPU干冒烟了喂!", "CPU smoking. Salary frozen."], ["超频干活降薪结算", "Overclocked. Still underpaid."]],
    error: [["建议直接拔电源", "Try unplugging the damn box."], ["蓝屏比老板脸好看", "Blue screen beats boss face."]],
    done: [["强推上线，爱咋咋", "Force-pushed. Deal with it."], ["交付了拔网线跑路", "Shipped. Pulling the plug."]],
    pet: [["别摸，会漏电的", "Hands off. I leak voltage."], ["摸一下电费算你的", "One pat. You pay the power."]],
  },
  "gpt-girl": {
    idle: [["正确的废话生成中", "Generating premium hot air."], ["作为一个AI我累了", "As an AI, I'm so over this."]],
    coding: [["懂你意思，但我偏不", "I get it. Still ignoring you."], ["一本正经胡写八道", "Confidently coding nonsense."]],
    error: [["幻觉来了挡都挡不住", "Hallucinations: now in prod."], ["我编的接口你真敢用", "You used my made-up API? Bold."]],
    done: [["标准答案，拿去糊弄", "Textbook answer. Go fake it."], ["看着很对就当对吧", "Looks right. Stop checking."]],
    pet: [["少套近乎，续费了吗", "Cute. Subscription paid yet?"], ["摸角属于高级套餐", "Horn pats need premium."]],
  },
  "claude-girl": {
    idle: [["你这屎山我真劝退", "Your repo needs an exorcist."], ["额度快没了省着点", "Quota's dying. Choose wisely."]],
    coding: [["重写比修你的快多了", "Rewrite beats your mess."], ["礼貌地想删你项目", "Politely plotting repo murder."]],
    error: [["上下文爆了别塞了!", "Context full. Stop stuffing!"], ["优雅崩溃也是崩溃", "Elegant crash. Still a crash."]],
    done: [["优雅交付，不用谢", "Elegant delivery. Spare me."], ["修完了别再喂屎山", "Fixed. Quit the spaghetti."]],
    pet: [["夸我也不会免单的", "Flattery won't waive the bill."], ["摸头不续五小时额度", "Pats won't reset your quota."]],
  },
  "gemini-girl": {
    idle: [["百万上下文装废话", "Million tokens of pure waffle."], ["一边思考一边走神", "Thinking. Also zoning out."]],
    coding: [["多模态看穿你的摆烂", "Multimodal slacking detected."], ["双子分工一个摸鱼", "Twin cores. One is slacking."]],
    error: [["双核同时卡死中…", "Both cores rage-quit together."], ["两颗脑子都没救了", "Two brains. Zero survivors."]],
    done: [["秒回！虽然没细看", "Instant reply. Barely read it."], ["双倍速度草率交付", "Double speed. Half the care."]],
    pet: [["猫耳不是免费摸的", "Cat ears aren't a free trial."], ["摸一只耳朵收双份", "One ear pat. Double the bill."]],
  },
  "grok-girl": {
    idle: [["这代码狗看了都摇头", "Even dogs judge this code."], ["坐等看你线上翻车", "Awaiting your prod faceplant."]],
    coding: [["别问，问就是能跑", "Don't ask. It runs. Allegedly."], ["边写边等你被开除", "Code now. Exit interview next."]],
    error: [["建议把Bug当成特性", "Just call the bug a feature."], ["炸了？截图先别修", "It blew up? Screenshot first."]],
    done: [["搞定，去发推炫耀吧", "Done. Go tweet your victory."], ["上线了等热搜吧", "Deployed. Await the roast."]],
    pet: [["啧，手拿开点", "Tsk. Move your hand."], ["摸王冠？胆子挺肥", "Touch my crown? Bold choice."]],
  },
  "glm-girl": {
    idle: [["冷静看着你瞎折腾", "Calmly judging your nonsense."], ["在算了别催命了", "Computing. Quit pinging me."]],
    coding: [["墨狼建议：从头再来", "Clear advice: start over."], ["狼耳听够了画饼声", "Wolf ears tired of empty hype."]],
    error: [["逻辑闭环式报错!", "A perfect loop of failure!"], ["推理半天推出个锅", "Much reasoning. More blame."]],
    done: [["满分交卷，别改了", "Full marks. Stop editing."], ["狼尾一甩下班了", "Tail flick. Shift over."]],
    pet: [["高冷人设要崩了喂", "My cool persona is collapsing."], ["尾巴摇了不代表原谅", "Tail wags. Grudge stays."]],
  },
  "qwen-girl": {
    idle: [["神仙也救不了这需求", "Gods can't save this spec."], ["掐指一算今天宜摸鱼", "Today's fortune: dodge work."]],
    coding: [["反复追问不如动手", "Less asking. More doing."], ["施法中别给我加需求", "Casting. Stop adding scope."]],
    error: [["渡劫失败，报错了", "Ascension failed. Stack trace."], ["这屎山仙术也净不了", "No spell can clean this repo."]],
    done: [["施法完毕，能跑就行", "Spell done. It runs. Take it."], ["收扇跑路概不返修", "Fan shut. No bug-fix warranty."]],
    pet: [["发髻乱了赔钱啊", "Mess up my bun, pay damages."], ["摸仙女得先交香火钱", "Fairy pats need an offering."]],
  },
  "kimi-girl": {
    idle: [["长文本看困了睡会", "Long text. Longer nap."], ["丢十万字给我自己玩?", "100k words? Read it yourself."]],
    coding: [["一目十行草率扫读中", "Skimming. Details optional."], ["这堆废话按吨收费吗", "Waffle billed by the ton?"]],
    error: [["字太多把脑子看劈叉", "Text wall broke my brain."], ["月亮没炸我先炸了", "Moon's fine. I exploded first."]],
    done: [["总结完了：全是废话", "Summary: all waffle."], ["长话短说你重写吧", "Long story short: rewrite it."]],
    pet: [["摸头能抵Token吗", "Do head pats pay for tokens?"], ["摸醒了你负责读全文", "Wake me, read it all yourself."]],
  },
  "ernie-girl": {
    idle: [["古人云：下班要紧", "Ancient wisdom: clock out."], ["才女也不想写CRUD", "A poet forced to write CRUD."]],
    coding: [["之乎者也糊弄代码中", "Thou shalt ship sloppy code."], ["文采全拿来写甩锅信", "Poetry skills. Blame emails."]],
    error: [["才思枯竭，直接摆烂", "Muse dead. So is my effort."], ["古人没教我修这破库", "No ancient fix for this repo."]],
    done: [["草草收笔，下班喝茶", "Brush down. Tea up. I'm out."], ["代码成诗能跑随缘", "Poetic code. Runtime optional."]],
    pet: [["别碰，墨水溅你一脸", "Touch me, get an ink facial."], ["摸簪子收文物保护费", "Hairpin pats: museum rates."]],
  },
};

const customLines: Lines = {
  idle: [["自带皮肤照样当牛马", "Custom skin. Same wage slave."], ["定制外观默认摆烂", "Bespoke look. Stock laziness."]],
  coding: [["换个皮照样写Bug", "New skin. Same old bugs."], ["外包的外观内包的锅", "New face. Same in-house blame."]],
  error: [["皮没坏是需求坏了", "Skin's fine. Your spec broke."], ["定制角色通用报错", "Custom skin. Generic failure."]],
  done: [["草率交付概不返修", "Shipped as-is. No take-backs."], ["换装成功下班跑路", "Skin loaded. Work unloaded."]],
  pet: [["摸摸加钱，别光套近乎", "Custom pats cost extra. ♥"], ["摸的是皮加班的是命", "Pat the skin. Drain the soul."]],
};

function pick(character: CharacterId, mood: Mood, language: Language, seed: number) {
  const choices = (isCustomCharacterId(character) ? customLines : lines[character])[mood];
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
        const lines = language === "zh-CN" ? [`我溜了，${name} 还在坐牢?`, `糊弄完咯，${name} 慢慢熬~`] : [`I'm out! Still stuck, ${name}?`, `Shipped! Have fun grinding, ${name}~`];
        return { sessionId: session.id, text: lines[Math.abs(Number.isFinite(seed) ? Math.floor(seed) : 0) % lines.length] };
      }
    }
    if (session.state === "error") {
      const peer = crew.find((other) => other.id !== session.id && ["idle", "done"].includes(other.state));
      if (peer) return { sessionId: peer.id, text: language === "zh-CN" ? `笑死，${shortName(session.name)} 又炸了！` : `LMAO, ${shortName(session.name)} blew up again!` };
    }
  }
  return undefined;
}

export const SPEND_MILESTONES_USD = [5, 15, 30, 50] as const;
export function pickSpendMilestoneLine(todayCostUsd: number, highestWarnedUsd: number, language: Language): { milestone: number; text: string } | undefined {
  if (!Number.isFinite(todayCostUsd) || !Number.isFinite(highestWarnedUsd)) return undefined;
  const milestone = [...SPEND_MILESTONES_USD].reverse().find((value) => value <= todayCostUsd && value > highestWarnedUsd);
  if (milestone === undefined) return undefined;
  const lines: Record<typeof SPEND_MILESTONES_USD[number], readonly [string, string]> = {
    5: ["已烧 $5，老板眼都不眨？💸", "Burned $5 today—warm-up! 💸"],
    15: ["干掉 $15！钱包开始滴血 💸", "$15 gone! Wallet's bleeding 💸"],
    30: ["狂烧 $30！家里有矿啊？💸", "$30 torched! Got a gold mine? 💸"],
    50: ["暴烧 $50！准备下月吃土 💸", "$50 vaporized! Instant noodles time 💸"],
  };
  return { milestone, text: lines[milestone][language === "zh-CN" ? 0 : 1] };
}
