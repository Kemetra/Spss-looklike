/** Mirrors `r_commands.rs` in the Rust core. */
export interface RCommand {
  library: string;
  name: string;
  title: string;
}

export interface CommandOption {
  name: string;
  kind: "none" | "null" | "yes_no" | "number" | "text" | "choice" | "code";
  usual: string;
  about: string;
  choices: string[];
}

export interface CommandForm {
  id: "only" | "columns" | "formula";
  options: CommandOption[];
}
