// Inget extra terminalfönster på Windows i release-bygget
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    latlistan_lib::run()
}
