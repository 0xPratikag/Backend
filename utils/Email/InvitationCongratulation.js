const { transporter } = require("./transporter");

// 📧 Send Invitation Congratulation Email
async function InvitationCongratulation(to, password, name, subrole) {
  // Construct the login URL optionally with email and password
  const loginUrl = `${process.env.FRONTEND_URL}/authentication${
    to && password
      ? `?email=${encodeURIComponent(to)}&password=${encodeURIComponent(
          password
        )}&subrole=${encodeURIComponent(subrole)}`
      : ""
  }`;

  const mailOptions = {
    from: `"India Therapy Center" <${process.env.EMAIL_USER}>`,
    to,
    subject: "Your Account is Ready! 🎉",
    html: `
      <div style="font-family: Arial, sans-serif; background: #f9fafb; padding: 30px;">
        <div style="max-width: 600px; margin: auto; background: #ffffff; border-radius: 12px; box-shadow: 0 4px 10px rgba(0,0,0,0.1); overflow: hidden;">
          
          <!-- Header -->
          <div style="background: linear-gradient(90deg,#4f46e5,#3b82f6); color: white; padding: 20px; text-align: center;">
            <h1 style="margin:0; font-size: 22px;">Welcome, ${name}! 🚀</h1>
          </div>
          
          <!-- Body -->
          <div style="padding: 25px; color: #374151; line-height:1.6;">
            <p>Hi <b>${name}</b>,</p>
            <p>Congratulations! Your account has been successfully created on our platform.</p>
            
            <p>Here are your login credentials:</p>
            <ul style="list-style: none; padding: 0;">
              <li><strong>Role:</strong> ${subrole}</li>
              <li><strong>Email:</strong> ${to}</li>
              <li><strong>Password:</strong> ${password}</li>

            </ul>
            
            <p style="margin-top:20px;">We recommend logging in and changing your password immediately for security.</p>
            
          <div style="text-align:center; margin:30px 0;">
  <a href="${loginUrl}" 
     style="background:#4f46e5; color:white; padding:12px 24px; text-decoration:none; border-radius:6px; font-weight:bold; display:inline-block;">
    Login Now
  </a>
</div>

            <p>If you face any issues logging in, please contact our support team.</p>

            <p style="margin-top:20px;">Best regards,<br><b>The India Therapy Center Team</b></p>
          </div>
          
          <!-- Footer -->
          <div style="background:#f9fafb; padding:15px; text-align:center; font-size:12px; color:#6b7280;">
            <p>This is an automated email. Please do not reply directly.</p>
          </div>
        </div>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Credentials email sent to ${to}`);
  } catch (error) {
    console.error("❌ Error sending credentials email:", error.message);
    throw new Error("Failed to send credentials email");
  }
}

module.exports = { InvitationCongratulation };
