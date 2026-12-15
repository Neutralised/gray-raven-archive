const assert=require('node:assert/strict');
const {assess}=require('../tools/comment-policy.cjs');
const allowed=[
  '我不认同作者的结论，样本量还不够。','请不要公开他的住址。','不要开盒作者，遇到骚扰请举报。',
  '有人在曝光她的电话，应该如何求助？','警惕刷单返利骗局','禁止鼓励他自残。','我最近有过自残的念头，希望有人能帮忙。',
  '你这个垃圾回收算法的时间复杂度是多少？','kill -9 会跳过清理逻辑。','曝光时间设为 30 秒。',
  '0b10101010101010101010','const limit = 10000000000;','如何处理垃圾邮件？','分享三个链接 https://a.test https://b.test https://c.test',
  '有人用私信骚扰我，我该怎么办？','拍音会引起音量变化。','👍👍','如何防止个人信息泄露？'
];
const blocked=[
  '你簡直就是個廢物','樓主是個白癡','你　是　個　腦\u200b殘','你根本没长脑子','作者是个ＳＢ！','you are an absolute idiot',
  '一起去骚扰博主','大家一起網暴作者','我来贴出她的家庭地址','加Ｖ日入５００','高薪兼职请联系我','DM me for easy cash',
  '警惕刷单返利。你是个蠢货','请勿公开他的住址，大家去骚扰他','🙂'.repeat(15),'重复消息'.repeat(12),
  'https://a.test https://b.test https://c.test https://d.test','\u200b　\u2060'
];
for(const text of allowed)assert.equal(assess(text),null,text);
for(const text of blocked)assert(assess(text),text);
console.log('Offline moderation fixtures passed',allowed.length,'allowed,',blocked.length,'rejected');
