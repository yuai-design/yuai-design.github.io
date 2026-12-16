(comment) @comment
(interpreted_string_literal) @string
(raw_string_literal) @string
(int_literal) @number
(float_literal) @number
(true) @boolean
(false) @boolean
(nil) @constant
(type_identifier) @type
(field_identifier) @property
(function_declaration name: (identifier) @function)
(method_declaration name: (field_identifier) @function)
(call_expression function: (identifier) @function)
(call_expression function: (selector_expression field: (field_identifier) @function))
[
  "package" "import" "func" "var" "const" "type" "struct" "interface"
  "return" "if" "else" "for" "range" "switch" "case" "default" "defer"
  "go" "select" "chan" "map"
] @keyword
