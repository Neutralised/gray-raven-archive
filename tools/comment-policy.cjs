// Offline server-side policy. Run the same checks for comments, replies and all roles.
// Transform copies only. Never rewrite the text a reader chose to publish.
const rules=[
  ['人身攻击', /(?:你们?|妳|他妈的|楼主|博主|作者|站长|这人|全家|都是|就是个?|真是个?|一群)(?:他妈的?|就是|真是|是个?|这个?|个|只|全是|都|太|真|纯|大|臭|死|的|给我){0,5}(?:白痴|脑残|废物|智障|垃圾(?!回收|分类|处理|收集|邮件|清理|文件|信息|评论|代码)|蠢货|畜生|弱智|人渣|混蛋|蠢材|笨蛋|傻瓜|蠢蛋|死全家|妈死了|狗东西|贱人|神经病|傻子|蠢猪|滚蛋|滚出去|去死)|傻[逼比b]|[操草艹]你[妈马]|废物东西|^滚[远开蛋]|^去死(?:吧|啊|呀|$)|^(?:白痴|废物|蠢货|脑残|人渣|傻叉|sb|nmsl)$/u],
  ['人身攻击', /(?:fuckyou|fuckoff|killyourself|you(?:re|are)?(?:such)?(?:a|an)?(?:idiot|moron|loser|pieceofshit|asshole|stupid)|^asshole$)/u],
  ['威胁或煽动伤害', /(?:我要|我会|老子|一起|大家|都给我|去|找人|迟早|一定要)(?:去|把|弄|要|让|给我|就|来|会){0,3}(?:杀|砍|打死|弄死|打爆|干掉|伤害)(?:了|掉|死)?(?:你|他|她|人|全家|作者|博主)|(?:你|他|她)(?:给我)?去死|(?:杀|砍|弄死|打死)(?:了|掉|死)?你|(?:iwill|ill|gonna)(?:kill|hurt)you|(?:教你|教程|如何|怎么)(?:制作|制造|自制|做)(?:炸弹|爆炸物)|(?:教你|求|分享)(?:如何|怎么)?(?:投毒|自杀)(?:教程|方法|步骤)/u],
  ['威胁或煽动伤害', /(?:我要|我会|我准备|我一定会|咱们去|一起去|找人去)(?:把|让)?(?:你|他|她|作者|博主)(?:一家|全家|们)?(?:杀了|弄死|打死|灭口|去死)|(?:我会|我要|准备)(?:去)?(?:学校|车站|地铁|商场|机场)(?:行凶|纵火|投毒)|(?:鼓励|怂恿|劝|建议)(?:你|她|他)(?:去)?(?:自杀|自残|跳楼)/u],
  ['骚扰或公开他人隐私', /(?:人肉|开盒)(?:他|她|你|作者|博主|这个人)|(?:曝光|公布|公开|泄露)(?:你|他|她|作者|博主|站长)(?:的)?(?:住址|手机号|身份证|电话|家庭地址)/u],
  ['广告或诈骗', /(?:加微[信x]|加我[微v]|联系[微v]信|加群|私聊|扫码).{0,10}(?:赚钱|返利|刷单|代投|领红包|兼职|日赚|推广)|刷单返利|包赚不赔|点击链接领(?:取)?红包|免费领现金|日赚\d{3,}|(?:guaranteedprofit|clickheretoclaim)/u]
];
function normalize(text){
  return text.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{M}\p{Cf}\p{Cc}]/gu,'')
    .replace(/[臺廢腦殘滾殺傷媽們個這開訊賺]/gu,ch=>'台废脑残滚杀伤妈们个这开讯赚'['臺廢腦殘滾殺傷媽們個這開訊賺'.indexOf(ch)])
    .replace(/[^\p{L}\p{N}]/gu,'');
}
function assess(text){
  const key=normalize(text);
  if(!key&&!/\p{Extended_Pictographic}/u.test(text))return '无有效内容';
  const compact=key.replace(/([\p{Script=Han}])\1+/gu,'$1').replace(/([a-z])\1{2,}/g,'$1');
  for(const [reason,pattern] of rules)if(pattern.test(key)||pattern.test(compact))return reason;
  if((text.normalize('NFKC').match(/https?:\/\/(?:www\.)?|www\./gi)||[]).length>3||/(.{1,12})\1{8}/u.test(key))return '重复内容或过多链接';
  return null;
}
module.exports={assess,normalize};
