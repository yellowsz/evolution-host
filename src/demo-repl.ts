// Quick scripted REPL demo — drives cli.ts with stdin
import { spawn } from "child_process";

const inputs = [
  "Python 里 sorted() 和 list.sort() 有什么区别？",
  "我们公司要做个内部知识库系统，10 人团队，帮我选技术栈",
  "/profile",
  "/exit",
];

const child = spawn("npx", ["tsx", "src/cli.ts"], {
  stdio: ["pipe", "inherit", "inherit"],
  shell: true,
});

let i = 0;
const send = () => {
  if (i < inputs.length) {
    child.stdin.write(inputs[i] + "\n");
    i++;
    setTimeout(send, 1500); // wait for reply
  } else {
    child.stdin.end();
  }
};

child.on("exit", (code) => process.exit(code ?? 0));
setTimeout(send, 1000);
