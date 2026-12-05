function supportedRuntime(version=process.versions.node) {
  const [major,minor,patch]=version.split('.').map(Number);
  return major===24 && (minor>22 || minor===22 && patch>=1)
    || major===26 && (minor>12 || minor===12 && patch>=1);
}
module.exports={supportedRuntime};
