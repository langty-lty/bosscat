import { isCustomCharacterId, type AgentState, type BuiltInCharacterId, type CharacterId } from "../types/agent";
import type { Language } from "../i18n";

type Mood = "idle" | "coding" | "error" | "done" | "pet";
type Lines = Record<Mood, readonly (readonly [string, string])[]>;
export interface CatReaction { text: string; until: number; pettedUntil?: number; pet?: boolean }

const lines: Record<BuiltInCharacterId, Lines> = {
  "nai-wa": {
    idle: [["脖子长好偷看别人", "Long neck. Copying your work."], ["呆若木鸡薪水照拿", "Blank stare. Full paycheck."]],
    coding: [["看不懂但先敲为敬", "No clue. Typing respectfully."], ["脖子伸长也看不懂", "Long neck, zero understanding."]],
    error: [["坏了，装死混过去", "Play dead. Collect paycheck."], ["脖子缩了锅也甩了", "Neck in. Blame out."]],
    done: [["草率交差，下一题", "Half-baked. Next ticket."], ["伸个脖子就算验收", "Neck stretched. QA complete."]],
    pet: [["拍扁了算工伤啊", "Flatten me? Workers' comp."], ["脖子按次收费谢谢", "Neck pats billed per touch."]],
  },
  "nai-dan": {
    idle: [["彻底躺平，勿扶", "Flat out. No resuscitation."], ["一颗蛋能有什么坏心思", "Just an egg. With bad ideas."]],
    coding: [["没手全靠意念编程", "No hands. Just vibes and bugs."], ["键盘滚一圈算写了", "Rolled on keys. Code done."]],
    error: [["完蛋，真成完蛋了", "Egg.exe is officially fried."], ["壳裂了，项目也裂了", "Cracked shell. Cracked build."]],
    done: [["滚去下班咯~", "Rolling out. Not my problem."], ["交了，别问熟没熟", "Shipped. Don't check the yolk."]],
    pet: [["再盘真要秃了!", "Keep rubbing. I'll go bald!"], ["轻点，工伤算你的", "Crack me, pay the damages."]],
  },
  "nai-dou": {
    idle: [["表面微笑内心骂娘", "Smiles out. Swears in."], ["给多少钱干多少活", "Minimum wage, minimum bean."]],
    coding: [["笑嘻嘻地写Bug", "Smiling while shipping bugs."], ["豆大点工资还想咋样", "Bean pay buys bean code."]],
    error: [["裂开了，字面意思", "I'm split. Literally."], ["笑不出来了赔钱", "Smile crashed. Refund me."]],
    done: [["糊弄学大师结业!", "Master of barely good enough."], ["笑着交差笑着跑路", "Smile, ship, flee the scene."]],
    pet: [["别戳，笑僵了都", "Stop poking. Smile's stuck."], ["捏豆收费不开发票", "Bean squeezing: cash only."]],
  },
  "xiao-nai-wa": {
    idle: [["张开双手准备摆烂", "Arms open. Work rejected."], ["今天也在快乐摸鱼", "Paid to croak. Dream job."]],
    coding: [["乱按键盘做法中", "Keyboard ritual. No skill."], ["呱两声假装有进度", "Two croaks. Call it progress."]],
    error: [["妈妈我把库搞炸了", "Mom, I nuked the database."], ["池子炸了先跳为敬", "Pond's on fire. Time to hop."]],
    done: [["芜湖！下班起飞!", "Ribbit! Clock-out speedrun."], ["呱完交差，禁止返工", "Croaked and shipped. No redo."]],
    pet: [["抱一下五块钱谢谢", "Hugs cost five bucks. Thanks."], ["呱也要收费的老板", "Even the ribbits cost extra."]],
  },
  "nai-mao": {
    idle: [["猫猫不语只是一味摆烂", "Silent cat. Loud refusal."], ["揣手手看你改Bug", "Paws tucked. Fix your own bug."]],
    coding: [["猫爪乱踩也能编译", "Walked on keys. It compiled."], ["踩一脚算一次提交", "One paw stomp, one commit."]],
    error: [["键盘自己动的手!", "Keyboard did it. Ask the keys."], ["喵的，锅别往猫身上甩", "Don't blame the damn cat."]],
    done: [["搞定，猫粮拿来", "Done. Kibble. Now."], ["交了，罐头先结一下", "Shipped. Settle the tuna bill."]],
    pet: [["撸猫按分钟计费", "Purrs billed by the minute."], ["摸够没，猫粮续上", "Done petting? Refill the bowl."]],
  },
  "nai-gou": {
    idle: [["舔狗写码一无所有", "Good dog. Bad salary."], ["摇尾巴不代表想加班", "Wags aren't overtime consent."]],
    coding: [["含泪接下第8版需求", "Spec v8. Tail down, tears up."], ["老板扔的锅也得叼", "Good dog. Fetching more blame."]],
    error: [["汪的一声哭出来", "Woof. That was a cry for help."], ["锅比饭盆还大啊", "Blame bowl bigger than dinner."]],
    done: [["交差！快夸我快夸", "Shipped! Praise me, damn it."], ["代码叼来了饭呢", "Code fetched. Where's food?"]],
    pet: [["摸头管饭我就干", "Pats and food. Then we talk."], ["尾巴摇累了加鸡腿", "Tail's tired. Add a drumstick."]],
  },
  "nai-cha": {
    idle: [["三分糖七分摆烂", "30% sugar. 70% doing nothing."], ["脑子进奶茶了勿扰", "Brain full of boba. Go away."]],
    coding: [["再催泼你一身奶茶", "Rush me, wear the milk tea."], ["珍珠都比需求有逻辑", "Boba has better logic."]],
    error: [["翻车了，洒了一地", "Build spilled. Sticky mess."], ["这锅奶茶我不背", "Not my tea-stained disaster."]],
    done: [["全糖去冰，准点下班", "Full sugar. Zero overtime."], ["封口交付别再戳了", "Sealed. Quit poking."]],
    pet: [["别晃！珍珠要吐了", "Stop shaking. Boba feels sick."], ["摸坏奶盖照价赔偿", "Break the foam, pay up."]],
  },
  "sigma-nai": {
    idle: [["强者从不看文档", "Docs are for mere mortals."], ["注释是弱者才写的", "Comments? My biceps explain."]],
    coding: [["硬刚生产环境不解释", "Rawdogging prod. No questions."], ["测试不跑胸肌来保", "Tests skipped. Pecs approved."]],
    error: [["报错？是编译器错了", "Compiler's wrong. I'm jacked."], ["代码没错世界错了", "Code's fine. Reality broke."]],
    done: [["基操勿6，退下吧", "Basic stuff. Stop clapping."], ["单手上线双手插兜", "One-hand deploy. Both pockets."]],
    pet: [["别摸，影响我练胸", "Hands off. Chest day."], ["胸肌不保修别乱按", "Pecs have no warranty. Stop."]],
  },
  "overtime-cat": {
    idle: [["老板画饼我摸鱼", "Boss sells hype. I sell naps."], ["带薪发呆，勿扰", "Paid to stare. Go away."]],
    coding: [["能跑就行别乱动!", "Touch it, you own it."], ["这屎山谁写的啊", "Who built this pile of crap?"], ["又改需求？毁灭吧", "New specs again? End me."]],
    error: [["肯定不是我的锅", "Definitely not my damn fault."], ["删库跑路倒计时", "DB wipe escape plan: pending."]],
    done: [["糊弄完了快下班!", "Good enough. Clock out now!"], ["跑通了！别问原理", "It works! Don't ask me how."]],
    pet: [["光摸头不涨薪是吧", "Pats again? Where's my raise?"], ["再摸算你加班费", "Extra pats billed as overtime."]],
  },
  "milk-dragon": {
    idle: [["摸鱼才是第一生产力", "Slacking is peak productivity."], ["先吃饱再假装干活", "Eat first. Fake work later."]],
    coding: [["瞎敲一通碰碰运气", "Mashing keys. Trust the carbs."], ["吃饱撑着写Bug", "Full belly. Fresh bugs."]],
    error: [["代码把脑子干烧了", "Code fried my last brain cell."], ["烤糊了不包退啊", "Burnt code. No refunds."]],
    done: [["居然没崩？我真牛", "Didn't crash? I'm a genius."], ["能跑了蛋糕端上来", "It runs. Bring the cake."]],
    pet: [["摸我可以别摸我饼", "Pat me. Hands off my cake."], ["摸头不能抵饭钱啊", "Pats won't cover my food bill."]],
  },
  doubao: {
    idle: [["脑子空空，全是豆浆", "No thoughts. Only soy milk."], ["圆润是为了方便滚", "Round for a quick getaway."]],
    coding: [["两眼一闭就是糊", "Eyes shut. Ship the paste."], ["豆浆搅匀当思考了", "Soy stirred. Thought done."]],
    error: [["坏了，脑浆摇匀了", "Oops. Brain is soy mush now."], ["糊锅了还问什么原理", "It's burnt. Quit asking how."]],
    done: [["包熟了，端走吧", "Bun's cooked. Take it and go."], ["凑合吃吧别挑刺", "Edible enough. Quit whining."]],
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
    coding: [["智谱清言：建议重开", "Clear advice: start over."], ["狼耳听够了画饼声", "Wolf ears tired of empty hype."]],
    error: [["逻辑闭环式报错!", "A perfect loop of failure!"], ["推理半天推出个锅", "Much reasoning. More blame."]],
    done: [["满分交卷，别改了", "Full marks. Stop editing."], ["狼尾一甩下班了", "Tail flick. Shift over."]],
    pet: [["高冷人设要崩了喂", "My cool persona is collapsing."], ["尾巴摇了不代表原谅", "Tail wags. Grudge stays."]],
  },
  "qwen-girl": {
    idle: [["神仙也救不了这需求", "Gods can't save this spec."], ["掐指一算今天宜摸鱼", "Today's fortune: dodge work."]],
    coding: [["千问万问不如不问", "A thousand asks. Zero sense."], ["施法中别给我加需求", "Casting. Stop adding scope."]],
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
