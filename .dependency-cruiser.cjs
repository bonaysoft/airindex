module.exports = { forbidden: [
 {name:'server-only',severity:'error',from:{path:'^(src|shared)/'},to:{path:'^server/'}},
 {name:'browser-only',severity:'error',from:{path:'^(server|shared)/'},to:{path:'^src/'}}
],options:{tsConfig:{fileName:'tsconfig.json'},doNotFollow:{path:'node_modules'}}}
