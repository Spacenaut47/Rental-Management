import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";
import Button from "./Button";
import { Skeleton } from "./skeleton";
import { Badge } from "./badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";
import { Separator } from "./separator";
import { Input } from "./input";
import { Checkbox } from "./checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

describe("shadcn/ui primitives", () => {
  it("merges classes cleanly with cn()", () => {
    const isHidden = false;
    expect(cn("px-2 py-1", isHidden && "hidden", "px-4")).toBe("py-1 px-4");
  });

  it("renders Card, Badge, Skeleton, Separator, Input, Checkbox, Tabs, and ToggleGroup", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
            <CardDescription>Overview card</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant="success">Active</Badge>
            <Skeleton className="h-4 w-20" />
            <Separator />
            <Input aria-label="Filter input" placeholder="Search..." />
            <Checkbox aria-label="Agree" />
            <Tabs defaultValue="a">
              <TabsList>
                <TabsTrigger value="a">First</TabsTrigger>
                <TabsTrigger value="b">Second</TabsTrigger>
              </TabsList>
              <TabsContent value="a">Tab A content</TabsContent>
              <TabsContent value="b">Tab B content</TabsContent>
            </Tabs>
            <ToggleGroup type="single" defaultValue="list">
              <ToggleGroupItem value="list">List</ToggleGroupItem>
              <ToggleGroupItem value="board">Board</ToggleGroupItem>
            </ToggleGroup>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm">
                  Info
                </Button>
              </TooltipTrigger>
              <TooltipContent>More details</TooltipContent>
            </Tooltip>
          </CardContent>
          <CardFooter>Footer</CardFooter>
        </Card>
      </TooltipProvider>,
    );

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Tab A content")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Second" }));
    expect(screen.getByText("Tab B content")).toBeInTheDocument();

    const agree = screen.getByRole("checkbox", { name: "Agree" });
    await user.click(agree);
    expect(agree).toHaveAttribute("data-state", "checked");
  });

  it("opens Dialog, Sheet, AlertDialog, Popover, and Select", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Dialog>
          <DialogTrigger asChild>
            <Button>Open dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Dialog title</DialogTitle>
              <DialogDescription>Dialog description</DialogDescription>
            </DialogHeader>
            <DialogFooter>OK</DialogFooter>
          </DialogContent>
        </Dialog>

        <Sheet>
          <SheetTrigger asChild>
            <Button>Open sheet</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Sheet title</SheetTitle>
              <SheetDescription>Sheet description</SheetDescription>
            </SheetHeader>
            <SheetFooter>Done</SheetFooter>
          </SheetContent>
        </Sheet>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button>Open alert</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm action</AlertDialogTitle>
              <AlertDialogDescription>Are you sure?</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction>Continue</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Popover>
          <PopoverTrigger asChild>
            <Button>Open popover</Button>
          </PopoverTrigger>
          <PopoverContent>Popover body</PopoverContent>
        </Popover>

        <Select defaultValue="usd">
          <SelectTrigger aria-label="Currency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="usd">USD</SelectItem>
            <SelectItem value="eur">EUR</SelectItem>
          </SelectContent>
        </Select>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    expect(await screen.findByText("Dialog title")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    expect(await screen.findByText("Sheet title")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Open alert" }));
    expect(await screen.findByText("Confirm action")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Open popover" }));
    expect(await screen.findByText("Popover body")).toBeInTheDocument();
  });
});
