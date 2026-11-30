import { useRequireUser } from "../hooks/useRequireUser";
import { usePolls } from "../hooks/usePolls.js"
import PollCard from "../components/PollCard.jsx";

function Polls() {
  const user = useRequireUser();
  const polls = usePolls();

  if (!user) {
    return null;
  }

  return (
    <div>
      <h2>Poll</h2>
      <div className="poll-list">
        {polls.map((poll) => (
          <PollCard
            key={poll.id}
            id={poll.id}
            title={poll.title}
            description={poll.description}
            allow_anonymous={poll.allow_anonymous}
            options={poll.options}
          />
        ))}
      </div>
    </div>
  );
}

export default Polls;
