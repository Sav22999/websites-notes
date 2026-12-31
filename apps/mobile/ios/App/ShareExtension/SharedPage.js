/* Run by Safari in the page when Notefox is chosen in the Share panel */
var ExtensionPreprocessingJS = {
  run: function (parameters) {
    parameters.completionFunction({
      url: location.href.split("#")[0],
      title: document.title,
      text: String(getSelection() || "").trim(),
    });
  },
};
