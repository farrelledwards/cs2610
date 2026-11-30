import { Link } from "react-router";
import {useState} from "react";

function PollCard({ id, title, description, allow_anonymous, options = [] }) {

/*  async function handleLike() {
    const res = await fetch(`/api/polls/${id}/likes`, { method: "POST" });
    const data = await res.json();
    setLikes(data.poll.likes);
  }*/

  return (
    <article className="poll-card">
      <h3>
        <Link to={`/polls/${id}`}>{title}</Link>
      </h3>
      {description && <p className="poll-description">{description}</p>}
      <ul className="poll-choices">
        {options.map((option) => (
          <li key={option.id} className="poll-choice">
            {option.text}
          </li>
        ))}
      </ul>
    </article>
  );
}

export default PollCard;
