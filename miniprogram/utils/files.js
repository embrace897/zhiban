// 本地文件操作只在用户点击后执行；不自动发送到任何联系人。
function saveArtifact(artifact) {
  return new Promise((resolve, reject) => {
    const filename = artifact.filename.replace(/[\\/:*?"<>|]/g, "_");
    const filePath = wx.env.USER_DATA_PATH + "/" + filename;
    wx.getFileSystemManager().writeFile({
      filePath,
      data: artifact.content,
      encoding: "utf8",
      success: () => resolve(filePath),
      fail: () => reject({ message: "文件保存失败，请检查小程序存储空间" }),
    });
  });
}
async function exportArtifact(artifact) {
  const filePath = await saveArtifact(artifact);
  wx.showActionSheet({
    itemList: ["复制文件正文", "分享文件（手动选择）"],
    success: (r) => {
      if (r.tapIndex === 0) wx.setClipboardData({ data: artifact.content });
      else if (typeof wx.shareFileMessage === "function") {
        wx.shareFileMessage({
          filePath,
          fileName: artifact.filename,
          fail: () =>
            wx.showToast({ title: "未分享，文件仍已保存", icon: "none" }),
        });
      } else
        wx.showModal({
          title: "文件已保存",
          content: "当前平台暂不支持分享文件，可重新点击后复制正文。",
          showCancel: false,
        });
    },
  });
  return filePath;
}
module.exports = { saveArtifact, exportArtifact };
