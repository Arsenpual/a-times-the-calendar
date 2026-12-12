import routineCardHtml from "./routine-card-v2.html?raw";

export default function ReminderCardRoutineMockup() {
  return (
    <div
      style={{
        width: "100%",
        background: "rgb(0 0 0 / 0.05)",
        borderRadius: "12px",
        padding: "1.25rem",
        display: "flex",
        justifyContent: "center",
      }}
      dangerouslySetInnerHTML={{ __html: routineCardHtml }}
    />
  );
}
