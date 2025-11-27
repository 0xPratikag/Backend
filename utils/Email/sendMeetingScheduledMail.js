const { transporter } = require("./transporter");

// 📧 Send Meeting Scheduled Email
async function sendMeetingScheduledMail(toEmails = [], meeting) {
  // meeting is the ScheduledMeeting document
  const { title, description, startTime, endTime, location, meetingLink } = meeting;

  const mailOptions = {
    from: `"India Therapy Center" <${process.env.EMAIL_USER}>`,
    to: toEmails.join(","), // multiple recipients
    subject: `📅 Meeting Scheduled: ${title}`,
    html: `
      <div style="font-family: Arial, sans-serif; background: #f9fafb; padding: 30px;">
        <div style="max-width: 600px; margin: auto; background: #ffffff; border-radius: 12px; box-shadow: 0 4px 10px rgba(0,0,0,0.1); overflow: hidden;">
          
          <!-- Header -->
          <div style="background: linear-gradient(90deg,#4f46e5,#3b82f6); color: white; padding: 20px; text-align: center;">
            <h1 style="margin:0; font-size: 22px;">Meeting Scheduled: ${title}</h1>
          </div>
          
          <!-- Body -->
          <div style="padding: 25px; color: #374151; line-height:1.6;">
            <p>Dear Participant,</p>
            <p>A new meeting has been scheduled. Please find the details below:</p>
            
            <ul style="list-style: none; padding: 0;">
              <li><strong>Title:</strong> ${title}</li>
              <li><strong>Description:</strong> ${description || "—"}</li>
              <li><strong>Start Time:</strong> ${new Date(startTime).toLocaleString()}</li>
              <li><strong>End Time:</strong> ${new Date(endTime).toLocaleString()}</li>
              <li><strong>Location:</strong> ${location}</li>
              <li><strong>Meeting Link:</strong> ${meetingLink || "Not provided"}</li>
            </ul>

            <p style="margin-top:20px;">Please make sure to join the meeting on time.</p>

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
    console.log(`✅ Meeting email sent to: ${toEmails.join(", ")}`);
  } catch (error) {
    console.error("❌ Error sending meeting email:", error.message);
    throw new Error("Failed to send meeting email");
  }
}

module.exports = { sendMeetingScheduledMail };
