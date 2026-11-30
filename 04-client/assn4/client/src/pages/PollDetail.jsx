import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useRequireUser } from "../hooks/useRequireUser";

function PollDetail() {
  const user = useRequireUser();
  const { id } = useParams();
  const [poll, setPoll] = useState(null);
  const [loading, setLoading] = useState(true);
  
  useEffect(() => {
    fetch(`/api/polls/${id}`)
      .then((res) => res.json())
      .then((data) => {
        console.log(data.poll);
        setPoll(data.poll);
        setLoading(false);
      });
           
  }, []);
 

  if (!user) {
    return null;
  }

  if (loading) {
    return <strong>Loading...</strong>
  }

  const totalVotes = poll.options.reduce((sum, o) => sum + o.vote_count, 0);

  return (
    <section className="card poll-detail">
      <header className="poll-detail-header">
        <h2>{poll.title}</h2>
        {poll.description && (
          <p className="poll-description">{poll.description}</p>
        )}
      </header>

      <form className="poll-vote-form">
        <fieldset className="poll-options">
          <legend className="visually-hidden">Choose an option</legend>
          {poll.options.map((option) => {
            const pct = totalVotes ? (option.vote_count / totalVotes) * 100 : 0;
            return (
              <label
                key={option.id}
                className="poll-option poll-option-tally"
                style={{ "--pct": `${pct}%` }}
              >
                <input type="radio" name="option" value={option.id} />
                <span className="poll-option-text">{option.text}</span>
                <span className="poll-option-count">
                  {option.vote_count} {option.vote_count === 1 ? "vote" : "votes"}
                  <span className="poll-option-pct">{Math.round(pct)}%</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="poll-vote-footer">
          <span className="poll-total">{totalVotes} total votes</span>
          <button type="submit" className="btn btn-primary">Vote</button>
        </div>
      </form>
    </section>
  );
}

export default PollDetail;
