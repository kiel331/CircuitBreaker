export const generatePuzzleData = (type, isLevel2, matrix = {}) => {
  let title = "";
  let clues = "";
  let answer = "";

  if (type === 'physics') {
    if (isLevel2) {
      title = "Physics (Level 2: Final Velocity)";
      // Kinematics: vf = vi + at
      const vi = Math.floor(Math.random() * 10) + 1;
      const a = Math.floor(Math.random() * 5) + 2;
      const t = Math.floor(Math.random() * 5) + 2;
      const vf = vi + (a * t);
      
      clues = `Initial Vel (vi) = ${vi} m/s\nAccel (a) = ${a} m/s²\nTime (t) = ${t} s\n\nFind Final Velocity (vf)`;
      answer = vf.toString();
    } else {
      title = "Physics (Level 1: Speed Triangle)";
      // v = d / t (Randomly solving for one of the three)
      const v = Math.floor(Math.random() * 10) + 2;
      const t = Math.floor(Math.random() * 10) + 2;
      const d = v * t;
      const missing = Math.floor(Math.random() * 3); // 0: speed, 1: distance, 2: time
      
      if (missing === 0) {
        clues = `Distance = ${d} m\nTime = ${t} s\n\nFind Speed (v)`;
        answer = v.toString();
      } else if (missing === 1) {
        clues = `Speed = ${v} m/s\nTime = ${t} s\n\nFind Distance (d)`;
        answer = d.toString();
      } else {
        clues = `Distance = ${d} m\nSpeed = ${v} m/s\n\nFind Time (t)`;
        answer = t.toString();
      }
    }
  } 
  
  else if (type === 'calculus') {
    // Finding the raw algebraic derivative string
    if (isLevel2) {
      title = "Calculus (Level 2: 3-Term f'(x))";
      // Using powers 4, 3, 2 so the derivative is always x^3, x^2, x
      const c1 = Math.floor(Math.random() * 5) + 2; 
      const c2 = Math.floor(Math.random() * 5) + 2; 
      const c3 = Math.floor(Math.random() * 5) + 2; 
      
      clues = `f(x) = ${c1}x^4 + ${c2}x^3 + ${c3}x^2\n\nFind f'(x)\n(Format: ax^3+bx^2+cx)`;
      // The answer will look exactly like: 16x^3+9x^2+4x
      answer = `${4*c1}x^3+${3*c2}x^2+${2*c3}x`;
    } else {
      title = "Calculus (Level 1: 2-Term f'(x))";
      // Using powers 3, 2 so the derivative is always x^2, x
      const c1 = Math.floor(Math.random() * 5) + 2; 
      const c2 = Math.floor(Math.random() * 5) + 2; 
      
      clues = `f(x) = ${c1}x^3 + ${c2}x^2\n\nFind f'(x)\n(Format: ax^2+bx)`;
      // The answer will look exactly like: 9x^2+4x
      answer = `${3*c1}x^2+${2*c2}x`;
    }
  }
  
  else if (type === 'matrix') {
    title = isLevel2 ? "Matrix (Level 2: 5-Pin)" : "Matrix (Level 1: 3-Pin)";
    const cols = ['A', 'B', 'C'];
    const rows = ['1', '2', '3'];
    const randomCell = () => `${cols[Math.floor(Math.random() * 3)]}${rows[Math.floor(Math.random() * 3)]}`;

    const count = isLevel2 ? 5 : 3;
    let cells = [];
    for(let i = 0; i < count; i++) {
      cells.push(randomCell());
    }
    
    clues = `Enter values for:\n${cells.join(' - ')}`;
    answer = cells.map(c => matrix[c] || '0').join('');
  } 
  
  else if (type === 'pin') {
    title = isLevel2 ? "Focus (Level 2: 15-Digit Retype)" : "Focus (Level 1: 10-Digit Retype)";
    const len = isLevel2 ? 15 : 10;
    let pin = "";
    for (let i = 0; i < len; i++) {
      pin += Math.floor(Math.random() * 10).toString();
    }
    
    clues = `Accurately retype this sequence:\n\n${pin}`;
    answer = pin;
  }

  return { title, clues, answer };
};