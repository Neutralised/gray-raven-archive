function check(ok,message='无权执行该操作',status=403){
  if(!ok)throw Object.assign(new Error(message),{status});
}
module.exports={check};
