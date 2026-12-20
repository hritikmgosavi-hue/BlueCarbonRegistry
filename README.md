# 🌊 BlueCarbon Registry & MRV

### Blockchain-Based Blue Carbon Monitoring, Reporting, Verification and Carbon Credit Management System

<p align="center">

**A technology-driven platform for transparent, secure and data-driven blue carbon ecosystem management.**

</p>

---

## 📌 Project Overview

**BlueCarbon Registry & MRV** is a blockchain-integrated digital platform designed to support the monitoring, reporting and verification (MRV) of blue carbon ecosystems and the management of carbon credits.

Blue carbon ecosystems, including mangroves, seagrass meadows and salt marshes, play an important role in capturing and storing atmospheric carbon dioxide. However, maintaining reliable environmental records, verifying carbon measurements and ensuring transparent carbon credit transactions can be challenging.

This project addresses these challenges by combining:

- Geographic Information System (GIS) technology.
- Carbon stock calculation and monitoring.
- Blockchain-based registry infrastructure.
- Digital project verification workflows.
- Carbon credit issuance, transfer and retirement.
- Evidence management and reporting.

The platform aims to improve transparency, traceability, accountability and accessibility throughout the blue carbon project lifecycle.

---

## 🎯 Project Objectives

1. Develop a centralized digital registry for blue carbon projects.
2. Enable monitoring of mangrove, seagrass and salt marsh ecosystems.
3. Calculate carbon stocks and carbon dioxide equivalent values.
4. Support structured environmental monitoring and evidence submission.
5. Implement verification and approval workflows for carbon-related records.
6. Integrate blockchain technology to support transparent registry operations.
7. Manage carbon credits through issuance, transfer and retirement.
8. Provide GIS-based visualization of project locations.
9. Generate digital reports and certificates.
10. Improve data accessibility and accountability for project stakeholders.

---

## ✨ Key Features

### 1. Project Registry Management
- Create and manage blue carbon projects.
- Record project location, ecosystem type and project area.
- Track project lifecycle and status.
- Maintain project ownership and associated records.

### 2. GIS-Based Project Visualization
- Interactive map-based project visualization.
- Geographic project location management.
- Spatial representation of registered blue carbon projects.
- GIS dashboard and analytics.

### 3. Carbon Calculation Engine
- Carbon calculation services for:
  - Mangroves.
  - Seagrass.
  - Salt marshes.
- Carbon stock calculations.
- Soil carbon stock calculations.
- Annualized carbon change calculations.
- Conversion between Mg C and Mg CO₂e.
- Calculation review and verification workflow.

### 4. Monitoring and Evidence Management
- Submit environmental monitoring records.
- Track ecosystem monitoring parameters.
- Upload supporting evidence.
- Support JPG, JPEG, PNG, WEBP and PDF evidence files.
- Monitor project progress and submitted information.

### 5. Verification and Approval
- Submit eligible projects and carbon calculations for review.
- Support administrator and reviewer workflows.
- Track verification status.
- Support approval, rejection and change-request decisions.

### 6. Blockchain Integration
- Ethereum-compatible smart contract infrastructure.
- Solidity-based BlueCarbonRegistry smart contract.
- Hardhat development and testing environment.
- Blockchain integration services.
- Transaction-oriented registry functionality.

### 7. Carbon Credit Management
- Carbon credit balance management.
- Credit issuance.
- Credit transfers.
- Credit retirement.
- Transaction history.
- Digital certificate generation.

### 8. Reports and Certificates
- Project and monitoring reports.
- PDF report generation.
- Carbon credit certificates.
- Excel and CSV exports.
- Digital records for project documentation.

### 9. User and Security Management
- User registration and authentication.
- JWT-based authentication.
- Protected application routes.
- User profile management.
- Password reset functionality.
- Role-based access restrictions.

### 10. Notification System
- Application notifications.
- Unread notification tracking.
- Notifications for relevant project activities and workflows.

---

## 🏗️ System Architecture

The project follows a modular, full-stack architecture.

```text
                 BLUECARBON REGISTRY & MRV
                            |
              +-------------+-------------+
              |                           |
         FRONTEND                     BACKEND
       React + Vite               Django REST API
              |                           |
              |                     +-----+------+
              |                     |            |
              |                  MongoDB      Business
              |                              Logic
              |                     |
              |              +------+-------+
              |              |              |
              |        Carbon Engine    Verification
              |              |              |
              |              +------+-------+
              |                     |
              +-------------+-------+
                            |
                   BLOCKCHAIN LAYER
                            |
                   Ethereum / Solidity
                            |
                  BlueCarbonRegistry
                     Smart Contract
```

### Main Components

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | React.js, Vite | User interface |
| Backend | Django, DRF | APIs and business logic |
| Database | MongoDB | Application data |
| Blockchain | Ethereum, Solidity | Smart contract infrastructure |
| Blockchain Development | Hardhat | Compilation and testing |
| GIS | Leaflet | Geographic visualization |
| Charts | Recharts | Data visualization |
| Authentication | JWT | Secure API authentication |
| PDF Generation | jsPDF | Reports and certificates |
| Excel Export | ExcelJS | Spreadsheet exports |

---

## 🛠️ Technology Stack

### Frontend
- React.js
- JavaScript
- Vite
- React Router
- Axios
- CSS
- Lucide React
- Leaflet and React Leaflet
- Recharts
- ExcelJS
- jsPDF

### Backend
- Python
- Django
- Django REST Framework
- Simple JWT
- PyMongo
- Python Dotenv
- Django CORS Headers

### Database
- MongoDB

### Blockchain
- Ethereum
- Solidity
- Hardhat
- Hardhat Toolbox
- Hardhat Ignition

### Development Tools
- Visual Studio Code
- Git
- GitHub
- Node.js
- npm
- Python
- MongoDB Shell

---

## 📂 Project Structure

```text
BlueCarbonRegistry/
│
├── backend/
│   ├── blockchain_integration/
│   ├── carbon_calculations/
│   │   └── services/
│   ├── config/
│   ├── credits/
│   ├── monitoring/
│   ├── notifications/
│   ├── projects/
│   ├── reports/
│   ├── users/
│   ├── verification/
│   ├── manage.py
│   └── requirements.txt
│
├── blockchain/
│   ├── contracts/
│   │   └── BlueCarbonRegistry.sol
│   ├── ignition/
│   │   └── modules/
│   │       └── BlueCarbonRegistry.js
│   ├── test/
│   │   └── BlueCarbonRegistry.js
│   ├── hardhat.config.js
│   ├── package.json
│   └── package-lock.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

---

## ⚙️ Installation and Setup

### Prerequisites

Install the following software before setting up the project:

- Python 3.11 or a compatible supported version.
- Node.js and npm.
- MongoDB.
- Git.
- Visual Studio Code.
- MetaMask (for wallet-based blockchain interactions).

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/BlueCarbonRegistry.git

cd BlueCarbonRegistry
```

Replace `YOUR_USERNAME` with your GitHub username.

### 2. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate the environment on Windows:

```powershell
.\venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Create a `.env` file inside the backend directory.

Configure the following environment variables:

```env
DJANGO_SECRET_KEY=your_secure_secret_key
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

MONGODB_URI=your_mongodb_connection_string
MONGODB_DATABASE=blue_carbon_registry
```

**Important:** Never commit your actual `.env` file or secret credentials to GitHub.

Run the Django system check:

```bash
python manage.py check
```

Start the backend server:

```bash
python manage.py runserver 127.0.0.1:8000
```

Backend API:

```text
http://127.0.0.1:8000/api/
```

### 3. Frontend Setup

Open another terminal and navigate to the frontend directory:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Frontend application:

```text
http://localhost:5173
```

### 4. Blockchain Setup

Open another terminal:

```bash
cd blockchain
```

Install dependencies:

```bash
npm install
```

Compile smart contracts:

```bash
npx hardhat compile
```

Run smart contract tests:

```bash
npm test
```

For local blockchain development, start a Hardhat node:

```bash
npx hardhat node
```

Deploy using the configured Hardhat Ignition module:

```bash
npx hardhat ignition deploy ignition/modules/BlueCarbonRegistry.js --network localhost
```

---

## 🔄 Application Workflow

```text
User Registration / Login
          |
          v
   Project Registration
          |
          v
   Project Location Mapping
          |
          v
   Environmental Monitoring
          |
          v
   Evidence Submission
          |
          v
   Carbon Calculations
          |
          v
    Review and Verification
          |
          v
    Approved Project / Data
          |
          v
    Carbon Credit Management
          |
          v
  Issue / Transfer / Retire
          |
          v
   Reports and Certificates
```

---

## 🧮 Carbon Calculation and Measurement

The carbon calculation module provides ecosystem-specific calculation services.

Supported ecosystem categories:

- Mangrove.
- Seagrass.
- Salt marsh.

The calculation infrastructure supports:

- Carbon stock calculations.
- Soil carbon stock estimation.
- Annualized carbon change.
- Carbon-to-CO₂e conversion.

**Unit conventions:**

| Unit | Description |
|---|---|
| Mg C | Megagrams of carbon |
| Mg CO₂e | Megagrams of carbon dioxide equivalent |
| ha | Hectares |

Carbon calculation results should be interpreted according to their input data, applicable methodology, assumptions and verification status.

---

## 🔐 Security Considerations

The platform incorporates security-related mechanisms such as:

- JWT authentication.
- Protected API endpoints.
- Role-based authorization.
- Environment-based configuration.
- Password reset functionality.
- Restricted verification and credit operations.

For deployment:

- Set `DJANGO_DEBUG=False`.
- Use a strong Django secret key.
- Configure production CORS and allowed hosts.
- Use HTTPS.
- Protect database credentials.
- Secure blockchain private keys.
- Review file-upload restrictions.
- Never publish `.env` files or private keys.

---

## 🧪 Testing

### Backend

Run Django checks:

```bash
python manage.py check
```

Run the backend test suite:

```bash
python manage.py test
```

### Frontend

Run linting:

```bash
npm run lint
```

Create a production build:

```bash
npm run build
```

### Blockchain

Compile smart contracts:

```bash
npx hardhat compile
```

Execute smart contract tests:

```bash
npm test
```

---

## 🚀 Future Scope

Potential future improvements include:

- Integration with satellite imagery and remote sensing datasets.
- Automated ecosystem monitoring.
- Advanced GIS-based carbon analysis.
- IoT-based environmental data collection.
- Integration with external carbon standards and registries.
- Enhanced blockchain auditability.
- Automated verification and anomaly detection.
- Machine learning-based ecosystem change analysis.
- Public project transparency dashboard.
- Production deployment and third-party integrations.

---

## 🌱 Expected Impact

BlueCarbon Registry & MRV aims to contribute to more transparent and accountable blue carbon project management by bringing environmental monitoring, carbon calculations, verification workflows and blockchain technology into a unified platform.

The project supports the broader objective of improving the management and documentation of coastal and marine carbon ecosystems.

---

## 👨‍💻 Development Team

**Project:** Blockchain-Based Blue Carbon Registry and MRV

**Project Type:** Final-Year Engineering Project

**Department:** Computer Engineering

**Institution:** Suman Ramesh Tulsiani Technical Campus – Faculty of Engineering

**University:** Savitribai Phule Pune University

### Contributors

- Hritik Gosavi
- Kartik
- Parth
- Apoorv

---

## 📄 Disclaimer

This project is developed for academic and research purposes.

Carbon calculation outputs, project verification records and carbon credit operations should not automatically be interpreted as independently certified environmental measurements, legally recognized carbon credits or compliance with any particular carbon standard.

Production use requires appropriate scientific methodology validation, independent verification, security review and regulatory compliance.

---

## ⭐ Support

If you find this project interesting, consider giving the repository a ⭐ on GitHub.

**Building transparent technology for blue carbon ecosystem management.**
