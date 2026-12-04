cask "onebrain" do
  arch arm: "aarch64", intel: "x86_64"

  version "0.2.0"
  sha256 :no_check

  url "https://github.com/0xTaoZ/onebrain-rooms/releases/download/v#{version}/OneBrain_#{version}_#{arch}.dmg"
  name "OneBrain"
  desc "Local-first multi-agent workspace with a Git-backed shared Team Brain"
  homepage "https://github.com/0xTaoZ/onebrain-rooms"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on macos: ">= :monterey"

  app "OneBrain.app"

  zap trash: [
    "~/Library/Application Support/com.openteams.desktop",
    "~/Library/Caches/com.openteams.desktop",
    "~/Library/Preferences/com.openteams.desktop.plist",
    "~/Library/Saved Application State/com.openteams.desktop.savedState",
  ]
end
