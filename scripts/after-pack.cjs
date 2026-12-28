const fs = require("node:fs");
const path = require("node:path");

/** electron-builder hook: copy the server, node_modules included, into the app. */
exports.default = async function afterPack(context) {
  const resources = context.packager.getResourcesDir(context.appOutDir);
  fs.cpSync(
    path.join(__dirname, "..", "desktop-bundle"),
    path.join(resources, "standalone"),
    { recursive: true },
  );
};
