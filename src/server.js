require('dotenv').config();
const app = require('./app');

const PORT = Number(process.env.PORT || 3000);

app.listen(PORT, () => {
  console.log(`RentDrive API berjalan pada http://localhost:${PORT}/api/v1`);
});
