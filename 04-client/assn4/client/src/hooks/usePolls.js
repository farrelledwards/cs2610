import { useState, useEffect } from "react";

export function usePolls() {
  const [polls, setPolls] = useState([]);
  
  useEffect(() => {
    fetch("/api/polls")
      .then((res) => res.json())
      .then((data) => {
        setPolls(data.polls);
        console.log(data.polls);
      });
           
  }, []);
  
  return polls;
}
