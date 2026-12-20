# The Pages branch is a standalone static tree. Exercise that exact tree,
# including every asset fetched at runtime, before pushing it.
{
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { self, nixpkgs }:
    let pkgs = nixpkgs.legacyPackages.x86_64-linux; in {
      checks.x86_64-linux.browser = pkgs.runCommand "pinterm-pages-browser" {
        nativeBuildInputs = [ pkgs.nodejs pkgs.chromium ];
        FONTCONFIG_FILE = pkgs.makeFontsConf { fontDirectories = [ pkgs.dejavu_fonts.minimal ]; };
      } ''
        export HOME=$TMPDIR
        cd ${self}
        test -s index.html
        test -s licenses/index.html
        timeout 90 node .checks/browser.mjs . guide
        timeout 120 node .checks/browser.mjs . pages
        touch "$out"
      '';
    };
}
