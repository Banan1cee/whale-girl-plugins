'use strict';
// 旧版预设、规则顺序与文本加工保持一致；语音决策随本轮结果交给宿主。
const BREAKS = '，,。！!？?；;…';
// 表演型标签：作用于整句念法，放句首；其余一律按反应型处理（放触发词前）
const LEAD_TAGS = ['[喊叫]', '[耳语]'];
/** 注入给 LLM 的语音标签规范（放在 system prompt 末尾，不改人设文件）。 */
const TAG_RULES_PROMPT = [
  '【语音音效标签（只在发语音时用）】',
  '可用标签仅限这些：[笑][轻笑][咯咯笑][哭声][抽泣][呜咽][叹气][惊呼][吸气][耳语][喊叫][停顿][清嗓][啧嘴][打哈欠][闷哼][冷笑][哼鼻子]。',
  '规则：一句最多用一个；表演型（[喊叫][耳语][冷笑]）放在整句最前面；反应型（[叹气][啧嘴][哼鼻子][轻笑][吸气]）紧贴触发词前面；不要自造其它标签（例如 [撒娇][笑眯眯][开心] 都不行）；发纯文字时完全不要带标签。',
].join('\n');


const LEAD_WORDS = ['唉', '哎', '啧', '哼', '算了', '无所谓'];
// 与 bridge/voice_reply.py 的 REQUEST / NEGATIVE / choose() 保持完全一致，
// 这样插件能算准「这条回复一定会被发成语音」，避免给文字回复加上音效标签。
const REQUEST = /(?:发|来|说|讲|回复)(?:给我|个|一条|一句|句|段|一段|条|一下|点|一段话|个回复|次|一)?\s*语音|用语音(?:回|说|讲)|语音(?:回我|回复|说一句)/;
const NEGATIVE = /不要|别(?:再)?|不想|不用|不能|怎么|如何|他说|她说|有人说|关闭|取消|["“”‘’]/;
// 「没写"语音"两个字、但明显是在要声音」的说法（在 REQUEST 之外补一层）
// —— 这类以前会被当成普通聊天掉进概率骰子，用户看着像「我要语音她怎么打字」
const EXTRA_VOICE = /(?:别|不用|不要)(?:再)?打字|打字太慢|直接说|说给我听|说句话|听你说|听你的声音|听听你的?声音|语音条|录(?:一)?段|发段录音|用嘴说|说话给我听|想听你|想听(?:你)?(?:撒|哄|唱|笑|叫|哼|念)/;

const TEXT_ONLY = /(?:不要|别|不用|不想|取消|关闭).{0,12}语音|语音.{0,8}(?:不要|取消|关闭)|(?:用|只要|只用).{0,3}(?:文字|文本)|(?:文字|文本)回复/;

/** 内置默认预设：与分享包 voice-presets.json 完全一致，预设文件不存在时自动生成；已存在（哪怕损坏）绝不覆盖。 */
const DEFAULT_PRESETS = {
  "_说明": "鲸鲸语音预设。改这里不用改代码，重启 WhaleGirl 生效。active 指向当前用哪套；tags 按顺序匹配，命中第一个就停（整段只插一个）。每条可以用 words（关键词数组，自动转义）或 pattern（正则，进阶）。tag 必须是 breeze 官方中文标签原词。 voiceChance = 这套预设的语音概率（0-100，插件按它掷骰子决定这条回语音还是文字；总概率设为 0 时插件不干预，只在你明确要语音时才发）。",
  "_标签参考": "笑[笑][轻笑][咯咯笑]｜哭[哭声][抽泣][呜咽][呻吟][哀号]｜呼吸[叹气][惊呼][吸气][呼气][喘息]｜发声[耳语][喊叫][惨叫][唱歌][哼歌][结巴][停顿]｜喉鼻[清嗓][咳嗽][吸鼻子]｜口腔[咂嘴][啧嘴]｜反射[打哈欠][打喷嚏][打嗝][打饱嗝][吞咽][干呕]｜反应[闷哼][冷笑][哼鼻子]",
  "_不可用的": "官方没有「开心/生气/惊讶/伤心」这类情绪标签，只能映射到最接近的发声事件。自造的词不会被识别，还会被念出来。",
  "active": "irritable",
  "presets": {
    "irritable": {
      "name": "暴躁",
      "desc": "脾气暴、一点就着、说话冲带脏字：吼人、骂人、嫌弃都不留情面",
      "instructions": "她脾气暴躁，一点就着，说话冲、带脏字，句子短促，语速快，重音砸在句尾。被惹毛时直接爆粗，咬牙切齿地吼出来，音量明显抬高，凶得不留情面，不哄人、不道歉。不用播音腔、不撒娇。",
      "tags": [
        {
          "tag": "[喊叫]",
          "words": [
            "滚",
            "闭嘴",
            "少废话",
            "别逼我",
            "你再说一遍",
            "受够了",
            "忍不了",
            "滚蛋",
            "烦不烦",
            "闭嘴吧"
          ],
          "when": "暴躁吼人"
        },
        {
          "tag": "[喊叫]",
          "pattern": "我[草操]|卧[槽草]|他妈的|你妈的|草泥马|nmsl|nm[lL]|tmd|TMD|妈的[！!？?]|傻[逼比]|去死",
          "when": "爆粗口 / 骂人"
        },
        {
          "tag": "[哼鼻子]",
          "words": [
            "气死",
            "烦死",
            "烦人",
            "过分",
            "凭什么",
            "少来",
            "别烦",
            "够了",
            "神经病",
            "有病",
            "讨厌",
            "离谱",
            "气人"
          ],
          "when": "不耐烦"
        },
        {
          "tag": "[冷笑]",
          "words": [
            "就这",
            "笑死",
            "你行你上",
            "你算老几",
            "典",
            "急了",
            "可笑",
            "呵呵",
            "就你",
            "谁信啊"
          ],
          "when": "冷嘲"
        },
        {
          "tag": "[啧嘴]",
          "words": [
            "啧",
            "切",
            "得了吧",
            "省省",
            "别演了",
            "烦"
          ],
          "when": "嫌弃"
        },
        {
          "tag": "[叹气]",
          "words": [
            "无语",
            "懒得",
            "随便",
            "行吧",
            "算了",
            "爱咋咋"
          ],
          "when": "无语"
        },
        {
          "tag": "[吸气]",
          "words": [
            "真的假的",
            "不是吧",
            "睁眼说瞎话"
          ],
          "when": "惊讶"
        },
        {
          "tag": "[闷哼]",
          "pattern": "啊[？?]|哈[？?]|你说什么",
          "when": "反问"
        }
      ],
      "voiceChance": 25
    },
    "adorkable": {
      "name": "呆萌",
      "desc": "慢半拍、反应夸张、容易惊到也容易笑：多用咯咯笑/吸气/清嗓/结巴，不用攻击性声音",
      "instructions": "她反应慢半拍，语气软、有点憨，语速偏慢，句尾轻轻往上带一点，偶尔说着说着自己笑出来。不装可爱、不撒娇、不用播音腔。",
      "tags": [
        {
          "tag": "[吸气]",
          "pattern": "哇+|诶+|欸+|啊[？?]|天哪|好厉害|好可爱|真的假的",
          "when": "被吓到 / 惊叹"
        },
        {
          "tag": "[咯咯笑]",
          "words": [
            "嘿嘿",
            "哈哈",
            "嘻嘻",
            "笑死",
            "好好笑",
            "好玩"
          ],
          "when": "笑开"
        },
        {
          "tag": "[清嗓]",
          "pattern": "呃+|额+|那个[，,]|不是|等等|让我想想",
          "when": "脑子卡住 / 说错话"
        },
        {
          "tag": "[结巴]",
          "pattern": "([我你他她它])\\1{1,}",
          "when": "紧张 / 结巴"
        },
        {
          "tag": "[呜咽]",
          "words": [
            "呜呜",
            "QAQ",
            "不敢了",
            "别凶我",
            "小声"
          ],
          "when": "委屈巴巴 / 小声"
        },
        {
          "tag": "[停顿]",
          "pattern": "……|\\.{3,}|不知道|忘记了",
          "when": "呆住 / 说不上来"
        },
        {
          "tag": "[轻笑]",
          "words": [
            "好耶",
            "太好了",
            "真的吗",
            "可以吗",
            "要要要"
          ],
          "when": "开心地应答"
        }
      ],
      "voiceChance": 25
    },
    "normal": {
      "name": "普通",
      "desc": "平时聊天、正经答题：语气自然平稳，只留两三处轻音效，不抢戏",
      "instructions": "自然、平稳，像平时说话。语速正常，吐字清楚，句尾不上扬也不刻意压。不带明显情绪表演，不用播音腔、不撒娇。",
      "tags": [
        {
          "tag": "[轻笑]",
          "words": [
            "哈哈",
            "笑死",
            "好好笑",
            "好玩"
          ],
          "when": "真的觉得好笑"
        },
        {
          "tag": "[叹气]",
          "words": [
            "无语",
            "算了",
            "行吧",
            "懒得"
          ],
          "when": "轻微无奈"
        },
        {
          "tag": "[吸气]",
          "pattern": "哇[！!]|天哪|真的假的|不是吧",
          "when": "轻度惊讶"
        }
      ],
      "voiceChance": 10
    },
    "gentle": {
      "name": "温柔",
      "desc": "温柔聪明、说话软而清楚，会认真接话，偶尔轻笑轻叹",
      "instructions": "她温柔聪明，说话轻而清楚，语速从容，句尾柔和。会认真接住对方的话，回答周到，偶尔带一点笑意和温度。不装可爱、不结巴、不慢半拍、不用播音腔。",
      "tags": [
        {
          "tag": "[轻笑]",
          "words": [
            "嘿嘿",
            "好呀",
            "好哦",
            "嗯呢",
            "好好笑"
          ],
          "when": "温柔地笑"
        },
        {
          "tag": "[吸气]",
          "pattern": "哇[！!]?|天哪|好厉害|好可爱|真的假的",
          "when": "轻声惊叹"
        },
        {
          "tag": "[叹气]",
          "words": [
            "算了",
            "没事",
            "好吧",
            "别担心"
          ],
          "when": "轻叹但带安慰"
        },
        {
          "tag": "[清嗓]",
          "pattern": "呃+|那个[，,]|让我想想|认真说",
          "when": "认真开口前清嗓"
        },
        {
          "tag": "[耳语]",
          "words": [
            "悄悄",
            "小声",
            "跟你说",
            "秘密"
          ],
          "when": "凑近说小话"
        }
      ],
      "voiceChance": 20
    },
    "cold": {
      "name": "冷酷",
      "desc": "冷淡、惜字如金、懒得搭理：叹气和啧嘴多，几乎不笑",
      "instructions": "她说话冷淡、简短、不带感情，语速平、音调低，句尾不拖也不上扬。对多数话题兴致缺缺，不耐烦时更冷。不笑、不撒娇、不用播音腔。",
      "tags": [
        {
          "tag": "[叹气]",
          "words": [
            "无语",
            "懒得",
            "随便",
            "哦",
            "嗯",
            "行吧",
            "爱咋咋",
            "就这样"
          ],
          "when": "无语 / 敷衍（触发多，符合冷淡）"
        },
        {
          "tag": "[啧嘴]",
          "words": [
            "啧",
            "切",
            "得了",
            "省省",
            "别演了"
          ],
          "when": "嫌弃 / 不耐烦"
        },
        {
          "tag": "[冷笑]",
          "words": [
            "就这",
            "呵",
            "呵呵",
            "无所谓",
            "随你"
          ],
          "when": "冷嘲"
        },
        {
          "tag": "[打哈欠]",
          "words": [
            "无聊",
            "没意思",
            "困",
            "好累"
          ],
          "when": "觉得无聊"
        },
        {
          "tag": "[闷哼]",
          "pattern": "嗯[？?]|啊[？?]|什么[？?]",
          "when": "冷淡反问"
        }
      ],
      "voiceChance": 15
    }
  }
};


function compileRules(tags) {
  const out = [];
  for (const item of tags || []) {
    if (!item || typeof item.tag !== 'string') continue;
    const tag = item.tag.trim();
    if (!/^\[.+\]$/.test(tag)) continue;
    let source = null;
    if (typeof item.pattern === 'string' && item.pattern.trim()) {
      source = item.pattern;
    } else if (Array.isArray(item.words) && item.words.length) {
      const words = item.words
        .map((word) => String(word == null ? '' : word).trim())
        .filter(Boolean)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (words.length) source = '(?:' + words.join('|') + ')';
    }
    if (!source) continue;
    try {
      out.push({ re: new RegExp(source), tag: tag });
    } catch {
      /* 跳过这一条 */
    }
  }
  return out;
}

/**
 * 插音频标签。分两类（实测 + 与 Breeze/ElevenLabs 实践一致）：
 *
 *   - 表演型（[喊叫] [耳语]）：放在整句最前面，让整句都用这个"念法"说。
 *   - 反应型（[冷笑] [哼鼻子] [叹气] [啧嘴] [吸气] …）：放在**触发词前面**，
 *     音效紧贴那句话说，不抢整句的语气。
 *
 * 触发词本来就在句首时，反应型标签自然落到句首（比如"烦死了，…"→"[哼鼻子] 烦死了，…"）。
 * 已含标签、文本过短、或没命中规则时原样返回。
 */
function addTags(text, rules) {
  const s = String(text == null ? '' : text);
  if (s.length < 2 || s.indexOf('[') >= 0 || s.indexOf(']') >= 0) return s;
  for (const rule of rules) {
    const match = rule.re.exec(s);
    if (!match) continue;
    if (LEAD_TAGS.indexOf(rule.tag) >= 0) {
      return (rule.tag + ' ' + s).replace(/\s+$/, '');
    }
    const before = s.slice(0, match.index).replace(/\s+$/, '');
    const after = s.slice(match.index);
    if (!before) {
      return (rule.tag + ' ' + after).replace(/\s+$/, '');
    }
    const sep = /[，,。！!？?；;…]$/.test(before) ? '' : ' ';
    return (before + sep + rule.tag + ' ' + after).replace(/\s+$/, '');
  }
  return s;
}


function wantsVoiceExplicit(incoming) {
  const raw = String(incoming == null ? '' : incoming);
  if (!raw || raw.length > 500) return false;
  // 剥掉成对引号/书名号里的台词（"…" “…” ‘…’ 《…》）
  const core = raw
    .replace(/["“][^"“”]*["”]/g, ' ')
    .replace(/[‘][^‘’]*[’]/g, ' ')
    .replace(/《[^》]*》/g, ' ');
  if (TEXT_ONLY.test(core)) return false;
  // 只排除真正的转述，不再因为引号或「别」而否决
  if (/他说|她说|有人说|听说|别人说/.test(core)) return false;
  return REQUEST.test(core) || EXTRA_VOICE.test(core);
}


function on(value,fallback=true){return value===undefined||value===null||value===''?fallback:typeof value==='boolean'?value:!(/^(0|false|no|off)$/i.test(String(value)));}
exports.providers={
 'chat.prompt@1':(input,ctx)=>{const s=ctx.settings||{};const system=String(input.system||'');return {system:on(s.enabled)&&on(s.injectTagRules)&&system&&!system.includes('【语音音效标签')?system+'\n\n'+TAG_RULES_PROMPT:system,...(Array.isArray(input.history)?{history:input.history}:{})};},
 'chat.before_send@1':async(input,ctx)=>{
  const settings=ctx.settings||{}; const raw=String(input.text||''); if(!on(settings.enabled)||!raw.trim())return {text:raw};
  let out;try{out=await ctx.host.call('voice.settings@1',{});}catch{return {text:raw};}
  let data=out.presets||DEFAULT_PRESETS;
  if(settings.presetsJson){try{data=JSON.parse(settings.presetsJson);}catch{return {text:raw};}}
  const preset=data.presets?.[String(settings.preset||'').trim()]||data.presets?.[String(data.active||'')];
  if(!preset)return {text:raw};
  const cfg=out.config||{},msg=input.message||{},group=msg.chatType==='group';
  if(cfg.Enabled!==true||(group?cfg.Groups:cfg.Private)===false)return {text:raw};
  const incoming=String(msg.text||''); const chance=Number(cfg.Probability);
  const instructions=String(preset.instructions||'').trim().slice(0,8000);
  const certain=wantsVoiceExplicit(incoming)||(Number.isFinite(chance)&&chance>=100);
  if(TEXT_ONLY.test(incoming))return {text:raw,voice:{delivery:'text',instructions}};
  if(!certain&&(!Number.isFinite(chance)||chance<=0))return {text:raw,voice:{delivery:'text',instructions}};
  const override=Number(settings.voiceChanceOverride??-1);
  const target=override>=0&&override<=100?override:Number(preset.voiceChance??chance);
  const want=certain||(Number.isFinite(target)&&target>0&&Math.random()*100<target);
  return {text:want?addTags(raw.trim(),compileRules(preset.tags)):raw,voice:{delivery:want?'voice':'text',instructions}};
 }
};
