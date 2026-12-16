(line_comment) @comment
(multiline_comment) @comment
(string_literal) @string
(integer_literal) @number
(real_literal) @number
(boolean_literal) @boolean
(type_identifier) @type
(function_declaration (simple_identifier) @function)
[
  "package" "import" "val" "var" "fun" "class" "interface" "object" "data"
  "override" "return" "if" "else" "when" "for" "in" "while" "try" "catch"
  "throw" "suspend" "null" "this" "super"
] @keyword
