import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeToggle } from "./ThemeToggle";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { describe, expect, it } from "vitest";

describe("ThemeToggle", () => {
  it("浅色时提示切换到深色，点击后 html.dark 生效并记忆", () => {
    render(<ThemeToggle />);
    const button = screen.getByRole("button", { name: "切换到深色主题" });
    fireEvent.click(button);
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(screen.getByRole("button", { name: "切换到浅色主题" })).toBeInTheDocument();
  });

  it("深色时提示切换到浅色，点击后移除 dark", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "切换到浅色主题" }));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});
