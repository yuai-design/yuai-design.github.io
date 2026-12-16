(comment) @comment
(string_literal) @string
(integer_literal) @number
(real_literal) @number
(boolean_literal) @boolean
(null_literal) @constant
(predefined_type) @type
(method_declaration name: (identifier) @function)
(class_declaration name: (identifier) @type)
(record_declaration name: (identifier) @type)
(invocation_expression function: (identifier) @function)
(invocation_expression function: (member_access_expression name: (identifier) @function))
[
  "using" "namespace" "public" "private" "internal" "static" "readonly"
  "class" "struct" "record" "interface" "var" "new" "return" "async" "await"
  "if" "else" "for" "foreach" "in" "while" "switch" "case" "try" "catch" "throw"
] @keyword
