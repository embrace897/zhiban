const config = require("../config");
let pendingLogin = null;
function raw(path, method, data, token) {
  return new Promise((resolve, reject) =>
    wx.request({
      url: config.baseUrl + path,
      method,
      data,
      timeout: 65000,
      header: {
        "content-type": "application/json",
        Authorization: token ? "Bearer " + token : "",
      },
      success: (r) =>
        r.statusCode >= 200 && r.statusCode < 300
          ? resolve(r.data.data)
          : reject({
              status: r.statusCode,
              message: r.data.error || "请求失败",
            }),
      fail: () => reject({ message: "无法连接服务，请检查网络和服务器地址" }),
    }),
  );
}
function login() {
  if (pendingLogin) return pendingLogin;
  pendingLogin = (
    config.demo
      ? Promise.resolve({})
      : new Promise((resolve, reject) =>
          wx.login({ success: resolve, fail: reject }),
        )
  )
    .then((r) => raw("/api/login", "POST", { code: r.code || "" }, ""))
    .then((r) => {
      wx.setStorageSync("zhibanToken", r.token);
      return r.token;
    })
    .finally(() => {
      pendingLogin = null;
    });
  return pendingLogin;
}
async function request(path, method = "GET", data = {}) {
  const token = wx.getStorageSync("zhibanToken") || (await login());
  try {
    return await raw(path, method, data, token);
  } catch (e) {
    if (e.status === 401) {
      // 并发旧请求的401不能清掉另一请求刚取得的新会话。
      if (wx.getStorageSync("zhibanToken") === token)
        wx.removeStorageSync("zhibanToken");
      throw { status: 401, message: "登录已过期，请刷新后重试" };
    }
    throw e;
  }
}
function error(e) {
  wx.showModal({
    title: "提示",
    content: e.message || "操作失败，请重试",
    showCancel: false,
  });
}
function confirm(content) {
  return new Promise((resolve) =>
    wx.showModal({
      title: "请确认",
      content,
      success: (r) => resolve(r.confirm),
      fail: () => resolve(false),
    }),
  );
}
module.exports = { request, error, confirm };
