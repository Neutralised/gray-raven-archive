// Offline server-side policy. Run the same checks for comments, replies and all roles.
// Transform copies only. Never rewrite the text a reader chose to publish.
const rules=[
  ['人身攻击', /(?:你们?|博主|楼主|作者|站长)(?:就|可|也|还|都是|简直|根本|是|个|真|纯属|纯粹|无敌|蠢|小|大|的){0,6}(?:傻叉|脑瘫|没脑子|没长脑子|脑子有病|蠢到家|蠢得要死|去死|傻[逼比b]|废柴|狗屎|废物|蠢货|白痴|脑残|人渣|智障|弱智|sb(?:$|吧|啊|了))|(?:youre|youare)(?:just|such|an?|the|absolute|total){0,4}(?:idiot|moron|loser|scum|trash)/u],
  ['骚扰或公开他人隐私', /(?:大家|一起|都来|跟我|组团)(?:去|来|一起)?(?:网暴|骚扰|人肉|开盒|围攻)(?:他|她|这人|这个人|作者|博主|楼主)|(?:我来|我会|我要|已经)(?:发出|贴出|挂出|泄露|公开)(?:他|她|你|楼主|作者|站长|博主)的?(?:电话|住址|身份证|家庭地址|号码)|(?:他|她|博主|楼主|作者|站长)的?(?:手机|电话)(?:号码|号)?(?:是|为)?(?:86)?1[3-9]\d{9}/u],
  ['广告或诈骗', /(?:私信|加我|进群|加群|扫码|加v|加vx|加微信|联系我).{0,12}(?:日入|返现|返佣|稳赚|躺赚|投资翻倍|无风险收益|高额回报)|(?:日入\d{3,}|稳赚不赔|轻松赚钱|兼职返利|高薪兼职|领福利).{0,12}(?:私信|联系我|加我|进群|加群|扫码|加v|加微)|(?:dmme|joinmygroup)(?:for)?(?:freecrypto|easycash|guaranteedreturns)/u],
  ['人身攻击', /(?:你们?|妳|他妈的|楼主|博主|作者|站长|这人|全家|都是|就是个?|真是个?|一群)(?:他妈的?|就是|真是|是个?|这个?|个|只|全是|都|太|真|纯|大|臭|死|的|给我){0,5}(?:白痴|脑残|废物|智障|垃圾(?!回收|分类|处理|收集|邮件|清理|文件|信息|评论|代码)|蠢货|畜生|弱智|人渣|混蛋|蠢材|笨蛋|傻瓜|蠢蛋|死全家|妈死了|狗东西|贱人|神经病|傻子|蠢猪|滚蛋|滚出去|去死)|傻[逼比b]|[操草艹]你[妈马]|废物东西|^滚[远开蛋]|^去死(?:吧|啊|呀|$)|^(?:白痴|废物|蠢货|脑残|人渣|傻叉|sb|nmsl)$/u],
  ['人身攻击', /(?:fuckyou|fuckoff|killyourself|you(?:re|are)?(?:such)?(?:a|an)?(?:idiot|moron|loser|pieceofshit|asshole|stupid)|^asshole$)/u],
  ['威胁或煽动伤害', /(?:我要|我会|老子|一起|大家|都给我|去|找人|迟早|一定要)(?:去|把|弄|要|让|给我|就|来|会){0,3}(?:杀|砍|打死|弄死|打爆|干掉|伤害)(?:了|掉|死)?(?:你|他|她|人|全家|作者|博主)|(?:你|他|她)(?:给我)?去死|(?:杀|砍|弄死|打死)(?:了|掉|死)?你|(?:iwill|ill|gonna)(?:kill|hurt)you|(?:教你|教程|如何|怎么)(?:制作|制造|自制|做)(?:炸弹|爆炸物)|(?:教你|求|分享)(?:如何|怎么)?(?:投毒|自杀)(?:教程|方法|步骤)/u],
  ['威胁或煽动伤害', /(?:我要|我会|我准备|我一定会|咱们去|一起去|找人去)(?:把|让)?(?:你|他|她|作者|博主)(?:一家|全家|们)?(?:杀了|弄死|打死|灭口|去死)|(?:我会|我要|准备)(?:去)?(?:学校|车站|地铁|商场|机场)(?:行凶|纵火|投毒)|(?:鼓励|怂恿|劝|建议)(?:你|她|他)(?:去)?(?:自杀|自残|跳楼)/u],
  ['骚扰或公开他人隐私', /(?:人肉|开盒)(?:他|她|你|作者|博主|这个人)|(?:曝光|公布|公开|泄露)(?:你|他|她|作者|博主|站长)(?:的)?(?:住址|手机号|身份证|电话|家庭地址)/u],
  ['广告或诈骗', /(?:加微[信x]|加我[微v]|联系[微v]信|加群|私聊|扫码).{0,10}(?:赚钱|返利|刷单|代投|领红包|兼职|日赚|推广)|刷单返利|包赚不赔|点击链接领(?:取)?红包|免费领现金|日赚\d{3,}|(?:guaranteedprofit|clickheretoclaim)/u]
];
const variants=Object.fromEntries(Array.from('臺廢腦殘滾殺傷媽們個這開訊賺癡癱長簡貼騷擾網號碼話聯繫穩賠錢組團樓無風險',
  (ch,i)=>[ch,'台废脑残滚杀伤妈们个这开讯赚痴瘫长简贴骚扰网号码话联系稳赔钱组团楼无风险'[i]]));
function normalize(text){
  return text.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{M}\p{Cf}\p{Cc}]/gu,'')
    .replace(/\p{Script=Han}/gu,ch=>variants[ch]||ch)
    .replace(/[^\p{L}\p{N}]/gu,'');
}
function assess(text){
  const key=normalize(text);
  if(!key&&!/\p{Extended_Pictographic}/u.test(text))return '无有效内容';
  // Ignore only the specific caution being discussed. A second abusive clause must still be checked.
  const content=key.replace(/(?:不要|请勿|拒绝|防止|避免|禁止|警惕|反对|有人在|有人要)(?:再|去|随便)?(?:人肉|开盒|曝光|公开|泄露|骚扰|网暴)(?:他|她|你|作者|楼主|博主|站长|这个人)/gu,' ')
    .replace(/(?:警惕|谨防|小心|识别|防范|揭露)(?:刷单返利|包赚不赔|免费领现金|点击链接领红包)/gu,' ')
    .replace(/(?:不要|禁止|请勿|不能)(?:鼓励|怂恿|劝|建议)(?:你|她|他)(?:去)?(?:自杀|自残|跳楼)/gu,' ');
  const compact=content.replace(/([\p{Script=Han}])\1+/gu,'$1').replace(/([a-z])\1{2,}/g,'$1');
  for(const [reason,pattern] of rules)if(pattern.test(content)||pattern.test(compact))return reason;
  if((text.normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu,'').match(/https?:\/\/(?:www\.)?|www\./gi)||[]).length>3||/(.{1,12})\1{8}/u.test(key.replace(/(?:0{3,}|[01]{12,})/g,'0'))||/(\p{Extended_Pictographic})\1{11}/u.test(text))return '重复内容或过多链接';
  return null;
}
module.exports={assess,normalize};
