cask "bosscat" do
  version "0.9.11"
  # Replace with the published DMG SHA-256 when cutting the release/tap update.
  # Do not invent a checksum for an artifact that has not been published yet.
  sha256 :no_check

  url "https://github.com/langty-lty/bosscat/releases/download/v#{version}/BossCat_#{version}_universal.dmg"
  name "BossCat"
  desc "Local AI activity companion with an animated desktop cat crew"
  homepage "https://github.com/langty-lty/bosscat"

  auto_updates true

  app "BossCat.app"

  postflight do
    system_command "/usr/bin/xattr", args: ["-cr", "#{appdir}/BossCat.app"]
  end

  uninstall launchctl: "dev.bosscat.desktop",
            quit:      "dev.bosscat.desktop"

  zap trash: [
    "~/Library/Application Support/dev.bosscat.desktop",
    "~/Library/Caches/dev.bosscat.desktop",
    "~/Library/LaunchAgents/dev.bosscat.desktop.plist",
    "~/Library/Logs/dev.bosscat.desktop",
    "~/Library/Preferences/dev.bosscat.desktop.plist",
    "~/Library/Saved Application State/dev.bosscat.desktop.savedState",
    "~/Library/WebKit/dev.bosscat.desktop",
  ]
end
