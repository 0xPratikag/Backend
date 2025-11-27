const { transporter } = require("./transporter");

// 📧 Send Invitation Email
async function sendInviteMail(to, inviteLink, inviterRole) {
  const mailOptions = {
    from: `"India Therapy Center" <${process.env.EMAIL_USER}>`,
    to,
    subject: "You're Invited to Join Our Platform 🎉",
    html: `
      <div style="font-family: Arial, sans-serif; background: #f9fafb; padding: 30px;">
        <div style="max-width: 600px; margin: auto; background: #ffffff; border-radius: 12px; box-shadow: 0 4px 10px rgba(0,0,0,0.1); overflow: hidden;">
          
          <!-- Header -->
          <div style="background: linear-gradient(90deg,#4f46e5,#3b82f6); color: white; padding: 20px; text-align: center;">
            <h1 style="margin:0; font-size: 22px;">Welcome to Our Platform 🚀</h1>
          </div>
          
          <!-- Body -->
          <div style="padding: 25px; color: #374151; line-height:1.6;">
            <p>Hi there,</p>
            <p>You have been invited to join our platform by <b>${inviterRole}</b>.</p>
            <p>Click the button below to accept your invitation:</p>
            
            <div style="text-align:center; margin:30px 0;">
              <a href="${inviteLink}" 
                 style="background:#4f46e5; color:white; padding:12px 24px; text-decoration:none; border-radius:6px; font-weight:bold; display:inline-block;">
                Accept Invitation
              </a>
            </div>
            
            <p>👉 This link will expire in 24 hours for security purposes.</p>
            <p style="margin-top:20px;">Best regards,<br><b>The Admin Team</b></p>
          </div>
          
          <!-- Footer -->
          <div style="background:#f9fafb; padding:15px; text-align:center; font-size:12px; color:#6b7280;">
            <p>If you did not expect this invitation, you can safely ignore this email.</p>
          </div>
        </div>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Invite email sent to ${to}`);
  } catch (error) {
    console.error("❌ Error sending invite email:", error.message);
    throw new Error("Failed to send invite email");
  }
}


module.exports = { sendInviteMail };
