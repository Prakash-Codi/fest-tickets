import { app } from './app.js';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be 32+ characters');
const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API on :${port}`));
