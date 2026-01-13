import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import session from "express-session";
import multer from "multer";
import dotenv from "dotenv";
dotenv.config();

const app = express();
const PORT = process.env.PORT || 6000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Set up EJS as the view engine
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Session configuration
app.use(
  session({
    secret: "your-secret-key",
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }, // set to true if using HTTPS
  })
);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = path.join(__dirname, "public", req.body.path || "");
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  },
});
const upload = multer({ storage: storage });

// Authentication middleware
const requireAuth = (req, res, next) => {
  if (req.session.user) {
    next();
  } else {
    res.redirect("/login");
  }
};

// Login routes
app.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/");
  }
  res.render("login", { error: null });
});

app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const userCorrect = username === process.env.AUTH_USERNAME;
  const passwordCorrect = password === process.env.AUTH_PASSWORD;

  if (userCorrect && passwordCorrect) {
    req.session.user = { username: username };
    res.redirect("/");
  } else {
    res.render("login", { error: "Invalid username or password" });
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy();
  res.redirect("/login");
});

// File upload route
app.post("/upload", requireAuth, upload.single("file"), (req, res) => {
  res.redirect(req.body.path ? `/${req.body.path}` : "/");
});

// Create folder route
app.post("/create-folder", requireAuth, (req, res) => {
  const { path: folderPath, folderName } = req.body;
  const fullPath = path.join(__dirname, "public", folderPath || "", folderName);

  if (!fullPath.startsWith(path.join(__dirname, "public"))) {
    return res.status(403).send("Access denied");
  }

  fs.mkdir(fullPath, { recursive: true }, (err) => {
    if (err) {
      console.error("Error creating folder:", err);
      return res.status(500).send("Error creating folder");
    }
    res.redirect(folderPath ? `/${folderPath}` : "/");
  });
});

// Browse directories and files
app.get("/", (req, res) => {
  handleBrowse(req, res, "");
});

app.get("/:path(*)", (req, res) => {
  handleBrowse(req, res, req.params.path);
});

function handleBrowse(req, res, requestedPath) {
  const fullPath = path.join(__dirname, "public", requestedPath);

  // Security check to prevent directory traversal
  if (!fullPath.startsWith(path.join(__dirname, "public"))) {
    return res.status(403).send("Access denied");
  }

  fs.stat(fullPath, (err, stats) => {
    if (err) {
      return res.status(404).send("Path not found");
    }

    if (stats.isFile()) {
      // If it's a file, serve it for download
      res.download(fullPath);
    } else {
      // If it's a directory, list its contents
      fs.readdir(fullPath, (err, items) => {
        if (err) {
          return res.status(500).send("Error reading directory");
        }

        const parentDir = requestedPath.split("/").slice(0, -2).join("/");
        const parentLink = parentDir ? `/${parentDir}` : "/";

        // Prepare items for the template
        const itemsList = items.map((item) => {
          const itemPath = path.join(fullPath, item);
          const stats = fs.statSync(itemPath);
          const isDirectory = stats.isDirectory();
          const itemUrl = `/${path.join(requestedPath, item)}`;

          return {
            name: item,
            url: itemUrl,
            isDirectory: isDirectory,
          };
        });

        // Sort items: directories first, then files
        itemsList.sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.name.localeCompare(b.name);
        });

        // Render the EJS template
        res.render("browse", {
          items: itemsList,
          requestedPath: requestedPath,
          parentLink: parentLink,
          user: req.session.user,
        });
      });
    }
  });
}

// Root
app.get("/", (req, res) => {
  res.redirect("/browse");
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
