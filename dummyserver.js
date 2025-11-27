const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const path = require("path");


const app = express();
app.use(express.json());
app.use(cors()); // This enables CORS for all origins

app.use("/uploads", express.static(path.join(__dirname, "uploads")));


const AuthRouter = require('./routes/Auth/auth');
const userRouter = require('./routes/User/userRouter');
// const RoleRouter = require("./routes/Roles/roles");
// const superAdminRoutes = require("./routes/SuperAdmin/superAdmin");


// const { authenticateUser } = require("./middleware/authMiddleware");
// const { checkRole } = require("./middleware/roles.middleware");




// app.use('/api', authRoutes); //user login or singup or forgot 
// app.use('/api/user', authenticateUser, checkRole("user"), userRoutes); // Only users
// app.use('/api/superadmin', authMiddleware, checkRole("superadmin"), superAdminRoutes); // Only superadmins
// app.use('/api/roles', rolesRoutes);


// console.log("👉 rolesRoutes is:", rolesRoutes);
// ✅ Connect to MongoDB Atlas using environment variable
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('✅ MongoDB Atlas connected');
    app.listen(3000, () => {
      console.log(`🚀 Server running at http://localhost:3000`);
    });
  })
  .catch(err => {
    console.error('❌ MongoDB connection error:', err);
  });
