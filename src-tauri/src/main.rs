// Sin ventana de consola en Windows (en Mac y Linux no cambia nada).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    virtualnamp_lib::run()
}
