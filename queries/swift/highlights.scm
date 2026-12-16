(comment) @comment
(multiline_comment) @comment
(line_string_literal) @string
(integer_literal) @number
(real_literal) @number
(boolean_literal) @boolean
(type_identifier) @type
(function_declaration name: (simple_identifier) @function)
[
  "import" "let" "var" "func" "struct" "class" "enum" "protocol" "extension"
  "return" "if" "for" "in" "while" "switch" "case"
] @keyword
