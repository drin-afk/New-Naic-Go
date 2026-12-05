const js=require('@eslint/js');
const globals=require('globals');
module.exports=[
  {ignores:['node_modules/**','storage/**','docs/**']},
  {files:['src/**/*.js','scripts/**/*.js'],languageOptions:{ecmaVersion:'latest',sourceType:'commonjs',globals:globals.node},rules:{...js.configs.recommended.rules,'no-unused-vars':'off','no-empty':['error',{allowEmptyCatch:true}]}},
];
