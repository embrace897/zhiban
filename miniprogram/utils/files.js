// 本地文件操作只在用户点击后执行；不自动发送到任何联系人。
const diagnostics = require("./privacyDiagnostics");
let sequence = 0;
function saveArtifact(artifact) {
  return new Promise((resolve, reject) => {
    const filename = artifact.filename.replace(/[\\/:*?"<>|]/g, "_");
    const dot = filename.lastIndexOf(".");
    const suffix = "-" + Date.now() + "-" + (++sequence);
    const unique = dot > 0 ? filename.slice(0, dot) + suffix + filename.slice(dot) : filename + suffix;
    const filePath = wx.env.USER_DATA_PATH + "/" + unique;
    wx.getFileSystemManager().writeFile({
      filePath,
      data: artifact.content,
      encoding: "utf8",
      success: () => resolve(filePath),
      fail: () => reject({ message: "文件保存失败，请检查小程序存储空间" }),
    });
  });
}
async function exportArtifact(artifact, report = () => {}) {
  const filePath = await saveArtifact(artifact);
  report({status: "saved", message: "文件已保存，请选择复制或分享。"});
  await new Promise((resolve, reject) => wx.showActionSheet({
    itemList: ["复制文件正文", "分享文件（手动选择）"],
    success: (r) => {
      if (!r || (r.tapIndex !== 0 && r.tapIndex !== 1)) {
        report({status: "no_choice", message: "未选择复制或分享，文件仍保存在小程序本地。"});resolve();return;
      }
      if (r.tapIndex === 0) wx.setClipboardData({ data: artifact.content,
        success: () => {report({status: "copied", message: "已复制文件正文。"});resolve();}, fail: () => reject({ message: "复制未完成，文件已保存在小程序本地，可重新导出。" }) });
      else if (typeof wx.shareFileMessage === "function") {
        wx.shareFileMessage({
          filePath,
          fileName: artifact.filename,
          success: () => {
            report({status: "share_api_success", message: "微信分享接口返回成功，请在接收端核对文件是否实际收到；本回调不单独证明送达。"});resolve();
          },
          fail: error => {
            const cancelled = /cancel/i.test(String(error && error.errMsg || ""));
            report({status: cancelled ? "share_cancelled" : "share_failed", message: cancelled ? "已取消分享，文件仍保存在小程序本地。" : "文件分享未完成：" + diagnostics.describe(error) + "。文件仍已保存。"});
            wx.showToast({ title: "未分享，文件仍已保存", icon: "none" });
            resolve();
          },
        });
      } else {
        report({status: "share_unsupported", message: "当前微信环境不支持分享文件，文件已保存，可选择复制正文。"});
        wx.showModal({
          title: "文件已保存",
          content: "当前平台暂不支持分享文件，可重新点击后复制正文。",
          showCancel: false,
          complete: resolve,
        });
      }
    },
    fail: error => {
      const cancelled = /cancel/i.test(String(error && error.errMsg || ""));
      report({status: cancelled ? "menu_cancelled" : "menu_failed", message: cancelled ? "已取消导出菜单，文件仍保存在小程序本地。" : "导出菜单未打开：" + diagnostics.describe(error) + "。文件仍已保存。"});
      wx.showToast({ title: "文件已保存到小程序本地", icon: "none" });
      resolve();
    },
  }));
  return filePath;
}
module.exports = { saveArtifact, exportArtifact };
