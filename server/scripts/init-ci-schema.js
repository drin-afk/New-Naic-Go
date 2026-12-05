if(process.env.CI!=='true'||process.env.PGDATABASE!=='naicgo_db')throw new Error('CI PostgreSQL initializer only.');
const {createConnection}=require('../src/config/postgres');
(async()=>{const connection=await createConnection();try{await require('../src/scripts/initPostgres').initialize(connection);}finally{await connection.end();}})().catch(error=>{console.error(error.code||error.message);process.exitCode=1;});
