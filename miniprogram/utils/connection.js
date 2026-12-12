const defaults = require("../config");
const storageKey = "zhibanDevConnection";
function validBaseUrl(value) {
  const match =
    /^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d{1,5})$/.exec(
      value,
    );
  if (!match) return false;
  const [a, b, c, d, port] = match.slice(1).map(Number);
  return (
    match.slice(1, 5).every((s) => String(Number(s)) === s) &&
    [a, b, c, d].every((n) => n >= 0 && n <= 255) &&
    port > 0 &&
    port <= 65535 &&
    (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))
  );
}
function current() {
  const local = defaults.demo && wx.getStorageSync(storageKey);
  return local &&
    validBaseUrl(local.baseUrl) &&
    typeof local.key === "string" &&
    local.key.length >= 24
    ? { baseUrl: local.baseUrl, key: local.key }
    : { baseUrl: defaults.baseUrl, key: "" };
}
function save(baseUrl, key) {
  if (!defaults.demo) throw { message: "正式模式不能切换为局域网演示" };
  baseUrl = baseUrl.trim();
  key = key.trim();
  if (!validBaseUrl(baseUrl) || !/^[A-Za-z0-9_-]{24,128}$/.test(key))
    throw {
      message: "请填写电脑的私有IPv4地址、端口和24至128位英文数字访问码",
    };
  wx.setStorageSync(storageKey, { baseUrl, key });
  wx.removeStorageSync("zhibanToken");
  wx.removeStorageSync("zhibanExperience");
}
function reset() {
  wx.removeStorageSync(storageKey);
  wx.removeStorageSync("zhibanToken");
  wx.removeStorageSync("zhibanExperience");
}
function requestEndpoint(){
  const endpoint=current();
  // 开发工具在电脑上运行，与手机所需主机地址不同；不改变域名/证书校验设置。
  if(endpoint.key&&typeof wx.getDeviceInfo==='function'&&wx.getDeviceInfo().platform==='devtools')
    return {...endpoint,baseUrl:'http://127.0.0.1:'+endpoint.baseUrl.split(':').pop()};
  return endpoint;
}
module.exports = { current, save, reset, validBaseUrl, requestEndpoint };
