(line_comment) @comment
(block_comment) @comment
(string_literal) @string
(raw_string_literal) @string
(char_literal) @string
(integer_literal) @number
(float_literal) @number
(boolean_literal) @boolean
(type_identifier) @type
(primitive_type) @type
(field_identifier) @property
(function_item name: (identifier) @function)
(call_expression function: (identifier) @function)
(call_expression function: (field_expression field: (field_identifier) @function))
(macro_invocation macro: (identifier) @function)
(mutable_specifier) @keyword
(self) @keyword
[
  "use" "mod" "pub" "fn" "let" "const" "struct" "enum" "impl" "trait"
  "for" "in" "while" "loop" "if" "else" "match" "return" "async" "await"
  "as" "where" "type" "ref" "move"
] @keyword
