# AWS Server Setup Guide - Magic Mirror App

This document provides step-by-step instructions for setting up AWS infrastructure for the Magic Mirror app deployment.

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [AWS Account Setup](#aws-account-setup)
3. [IAM User Creation](#iam-user-creation)
4. [VPC and Networking Setup](#vpc-and-networking-setup)
5. [RDS Database Setup](#rds-database-setup)
6. [S3 Bucket Configuration](#s3-bucket-configuration)
7. [EC2 Instance Setup](#ec2-instance-setup)
8. [Load Balancer Configuration](#load-balancer-configuration)
9. [ElastiCache Redis Setup](#elasticache-redis-setup)
10. [CloudWatch Monitoring](#cloudwatch-monitoring)
11. [Security Groups Configuration](#security-groups-configuration)
12. [SSL Certificate Setup](#ssl-certificate-setup)
13. [Elastic Beanstalk Alternative](#elastic-beanstalk-alternative)
14. [Final Configuration](#final-configuration)

---

## Prerequisites

Before starting, ensure you have:
- AWS account with billing information
- Domain name registered (for SSL and custom URLs)
- Credit card for AWS charges
- Basic understanding of AWS services
- AWS CLI installed on your local machine

### Install AWS CLI
```bash
# macOS
brew install awscli

# Or download from AWS
curl "https://awscli.amazonaws.com/AWSCLIV2.pkg" -o "AWSCLIV2.pkg"
sudo installer -pkg AWSCLIV2.pkg -target /

# Verify installation
aws --version
```

---

## AWS Account Setup

### Step 1: Create AWS Account
1. Visit [AWS Console](https://console.aws.amazon.com/)
2. Click "Create a new AWS account"
3. Enter email, password, and AWS account name
4. Complete phone verification
5. Add payment method (credit card required)
6. Choose support plan (Basic is free)

### Step 2: Set Up Billing Alerts
1. Go to **AWS Billing Dashboard**
2. Navigate to **Preferences** > **Billing preferences**
3. Enable "Receive Billing Alerts"
4. Go to **CloudWatch** > **Billing** > **Create Alarm**
5. Set threshold (e.g., $50/month for development)

---

## IAM User Creation

### Step 1: Create IAM User for Application
1. Navigate to **IAM** > **Users** > **Add users**
2. Username: `magic-mirror-app-user`
3. Access type: ✅ **Programmatic access**
4. Click **Next: Permissions**

### Step 2: Create IAM Policy
1. Click **Attach policies directly**
2. Click **Create policy**
3. Use JSON tab and paste:

```json
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "s3:GetObject",
                "s3:PutObject",
                "s3:DeleteObject",
                "s3:ListBucket"
            ],
            "Resource": [
                "arn:aws:s3:::magic-mirror-app-bucket",
                "arn:aws:s3:::magic-mirror-app-bucket/*"
            ]
        },
        {
            "Effect": "Allow",
            "Action": [
                "rds:DescribeDBInstances",
                "rds:DescribeDBClusters"
            ],
            "Resource": "*"
        }
    ]
}
```

4. Name: `MagicMirrorAppPolicy`
5. Click **Create policy**

### Step 3: Attach Policy to User
1. Go back to user creation
2. Search and select `MagicMirrorAppPolicy`
3. Click **Next: Tags** (optional)
4. Click **Next: Review**
5. Click **Create user**
6. **IMPORTANT**: Save the Access Key ID and Secret Access Key

### Step 4: Configure AWS CLI
```bash
aws configure
# AWS Access Key ID: [Your Access Key]
# AWS Secret Access Key: [Your Secret Key]
# Default region name: us-east-1
# Default output format: json
```

---

## VPC and Networking Setup

### Step 1: Create VPC
1. Navigate to **VPC** > **Your VPCs** > **Create VPC**
2. Configuration:
   - Name: `magic-mirror-vpc`
   - IPv4 CIDR: `10.0.0.0/16`
   - IPv6 CIDR: No IPv6 CIDR block
   - Tenancy: Default
3. Click **Create VPC**

### Step 2: Create Subnets
Create 4 subnets (2 public, 2 private in different AZs):

**Public Subnet 1:**
- Name: `magic-mirror-public-1a`
- VPC: Select created VPC
- Availability Zone: `us-east-1a`
- IPv4 CIDR: `10.0.1.0/24`

**Public Subnet 2:**
- Name: `magic-mirror-public-1b`
- VPC: Select created VPC
- Availability Zone: `us-east-1b`
- IPv4 CIDR: `10.0.2.0/24`

**Private Subnet 1:**
- Name: `magic-mirror-private-1a`
- VPC: Select created VPC
- Availability Zone: `us-east-1a`
- IPv4 CIDR: `10.0.3.0/24`

**Private Subnet 2:**
- Name: `magic-mirror-private-1b`
- VPC: Select created VPC
- Availability Zone: `us-east-1b`
- IPv4 CIDR: `10.0.4.0/24`

### Step 3: Create Internet Gateway
1. Navigate to **Internet Gateways** > **Create internet gateway**
2. Name: `magic-mirror-igw`
3. Click **Create internet gateway**
4. Select the gateway and click **Actions** > **Attach to VPC**
5. Select your VPC and click **Attach internet gateway**

### Step 4: Create Route Tables
**Public Route Table:**
1. **Route Tables** > **Create route table**
2. Name: `magic-mirror-public-rt`
3. VPC: Select your VPC
4. Click **Create route table**
5. Select the route table > **Routes** > **Edit routes**
6. Add route: `0.0.0.0/0` → Internet Gateway
7. **Subnet associations** > **Edit subnet associations**
8. Associate both public subnets

**Private Route Table:**
1. Create another route table: `magic-mirror-private-rt`
2. VPC: Select your VPC
3. Associate both private subnets
4. (NAT Gateway routes will be added later if needed)

---

## RDS Database Setup

### Step 1: Create Database Subnet Group
1. Navigate to **RDS** > **Subnet groups** > **Create DB subnet group**
2. Configuration:
   - Name: `magic-mirror-db-subnet-group`
   - Description: `Database subnet group for Magic Mirror app`
   - VPC: Select your VPC
   - Availability Zones: `us-east-1a`, `us-east-1b`
   - Subnets: Select both private subnets
3. Click **Create**

### Step 2: Create RDS Database
1. Navigate to **RDS** > **Databases** > **Create database**
2. Configuration:
   - Engine: **MySQL**
   - Version: **8.0.39** (latest)
   - Templates: **Free tier** (for testing) or **Production**
   - DB instance identifier: `magic-mirror-db`
   - Master username: `admin`
   - Password: Generate strong password (save it!)
   - Instance class: `db.t3.micro` (free tier) or `db.t3.small`
   - Storage: 20 GB (can auto-scale)
   - VPC: Select your VPC
   - Subnet group: Select created subnet group
   - Public access: **No**
   - VPC security group: Create new `magic-mirror-db-sg`
   - Initial database name: `magic_mirror_app`
3. Click **Create database**

### Step 3: Configure Database Security Group
1. Navigate to **EC2** > **Security Groups**
2. Find `magic-mirror-db-sg`
3. **Inbound rules** > **Edit inbound rules**
4. Add rule:
   - Type: **MySQL/Aurora**
   - Port: **3306**
   - Source: **Custom** (will add EC2 security group later)
5. Click **Save rules**

---

## S3 Bucket Configuration

### Step 1: Create S3 Bucket
1. Navigate to **S3** > **Create bucket**
2. Configuration:
   - Bucket name: `magic-mirror-app-bucket-[random-string]`
   - Region: `us-east-1`
   - Block all public access: **Unchecked** (we'll configure specific permissions)
   - Versioning: **Enable**
   - Server-side encryption: **Enable** (SSE-S3)
3. Click **Create bucket**

### Step 2: Configure Bucket Policy
1. Select your bucket > **Permissions** > **Bucket policy**
2. Add policy:

```json
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Sid": "PublicReadGetObject",
            "Effect": "Allow",
            "Principal": "*",
            "Action": "s3:GetObject",
            "Resource": "arn:aws:s3:::magic-mirror-app-bucket-[your-random-string]/public/*"
        },
        {
            "Sid": "AllowApplicationUser",
            "Effect": "Allow",
            "Principal": {
                "AWS": "arn:aws:iam::[YOUR-ACCOUNT-ID]:user/magic-mirror-app-user"
            },
            "Action": [
                "s3:GetObject",
                "s3:PutObject",
                "s3:DeleteObject"
            ],
            "Resource": "arn:aws:s3:::magic-mirror-app-bucket-[your-random-string]/*"
        }
    ]
}
```

### Step 3: Configure CORS
1. **Permissions** > **Cross-origin resource sharing (CORS)**
2. Add configuration:

```json
[
    {
        "AllowedHeaders": ["*"],
        "AllowedMethods": ["GET", "PUT", "POST", "DELETE"],
        "AllowedOrigins": ["*"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3000
    }
]
```

---

## EC2 Instance Setup

### Step 1: Create Key Pair
1. Navigate to **EC2** > **Key Pairs** > **Create key pair**
2. Name: `magic-mirror-key`
3. Key pair type: **RSA**
4. Private key file format: **.pem**
5. Click **Create key pair**
6. **Save the .pem file securely**

### Step 2: Create EC2 Security Group
1. **Security Groups** > **Create security group**
2. Configuration:
   - Name: `magic-mirror-web-sg`
   - Description: `Security group for Magic Mirror web servers`
   - VPC: Select your VPC
   - Inbound rules:
     - **SSH**: Port 22, Source: Your IP
     - **HTTP**: Port 80, Source: 0.0.0.0/0
     - **HTTPS**: Port 443, Source: 0.0.0.0/0
     - **Custom**: Port 8000, Source: 0.0.0.0/0 (for Laravel dev server)
3. Click **Create security group**

### Step 3: Launch EC2 Instance
1. **Instances** > **Launch instances**
2. Configuration:
   - Name: `magic-mirror-web-server`
   - AMI: **Amazon Linux 2023** (64-bit x86)
   - Instance type: **t3.micro** (free tier) or **t3.small**
   - Key pair: Select `magic-mirror-key`
   - Network: Select your VPC
   - Subnet: Select public subnet 1a
   - Auto-assign public IP: **Enable**
   - Security group: Select `magic-mirror-web-sg`
   - Storage: 20 GB gp3
3. Click **Launch instance**

### Step 4: Connect to EC2 Instance
```bash
# Set permissions for key file
chmod 400 magic-mirror-key.pem

# Connect to instance
ssh -i magic-mirror-key.pem ec2-user@[PUBLIC-IP]
```

### Step 5: Install Server Software
```bash
# Update system
sudo yum update -y

# Install PHP 8.2
sudo yum install -y amazon-linux-extras
sudo amazon-linux-extras install -y php8.2

# Install required PHP extensions
sudo yum install -y php-cli php-fpm php-mysql php-json php-opcache php-xml php-gd php-mbstring php-curl php-zip php-bcmath php-intl php-fileinfo

# Install Composer
curl -sS https://getcomposer.org/installer | php
sudo mv composer.phar /usr/local/bin/composer

# Install Node.js
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# Install Nginx
sudo yum install -y nginx

# Install Git
sudo yum install -y git

# Start and enable services
sudo systemctl start nginx
sudo systemctl enable nginx
sudo systemctl start php-fpm
sudo systemctl enable php-fpm
```

---

## Load Balancer Configuration

### Step 1: Create Application Load Balancer
1. Navigate to **EC2** > **Load Balancers** > **Create Load Balancer**
2. Select **Application Load Balancer**
3. Configuration:
   - Name: `magic-mirror-alb`
   - Scheme: **Internet-facing**
   - IP address type: **IPv4**
   - VPC: Select your VPC
   - Mappings: Select both public subnets
   - Security groups: Create new `magic-mirror-alb-sg`
     - HTTP: Port 80, Source: 0.0.0.0/0
     - HTTPS: Port 443, Source: 0.0.0.0/0

### Step 2: Create Target Group
1. **Target Groups** > **Create target group**
2. Configuration:
   - Target type: **Instances**
   - Target group name: `magic-mirror-tg`
   - Protocol: **HTTP**
   - Port: **80**
   - VPC: Select your VPC
   - Health check path: `/api/health`
3. Click **Create target group**
4. Select target group > **Targets** > **Register targets**
5. Select your EC2 instance and click **Include as pending below**
6. Click **Register pending targets**

### Step 3: Add Listeners to Load Balancer
1. Go back to Load Balancer creation
2. **Listeners and routing**:
   - Protocol: **HTTP**
   - Port: **80**
   - Default action: Forward to `magic-mirror-tg`
3. Click **Create load balancer**

---

## ElastiCache Redis Setup

### Step 1: Create Cache Subnet Group
1. Navigate to **ElastiCache** > **Subnet groups** > **Create subnet group**
2. Configuration:
   - Name: `magic-mirror-cache-subnet-group`
   - Description: `Cache subnet group for Magic Mirror app`
   - VPC: Select your VPC
   - Subnets: Select both private subnets
3. Click **Create**

### Step 2: Create Redis Cluster
1. **ElastiCache** > **Redis clusters** > **Create Redis cluster**
2. Configuration:
   - Cluster name: `magic-mirror-redis`
   - Engine version: **7.0**
   - Node type: **cache.t3.micro**
   - Number of replicas: **0** (for development)
   - Subnet group: Select created subnet group
   - Security groups: Create new `magic-mirror-redis-sg`
3. Click **Create**

### Step 3: Configure Redis Security Group
1. Navigate to **EC2** > **Security Groups**
2. Find `magic-mirror-redis-sg`
3. **Inbound rules** > **Edit inbound rules**
4. Add rule:
   - Type: **Custom TCP**
   - Port: **6379**
   - Source: Security group `magic-mirror-web-sg`
5. Click **Save rules**

---

## CloudWatch Monitoring

### Step 1: Create CloudWatch Dashboard
1. Navigate to **CloudWatch** > **Dashboards** > **Create dashboard**
2. Dashboard name: `magic-mirror-monitoring`
3. Add widgets:
   - **EC2 CPU Utilization**
   - **RDS Database Connections**
   - **ALB Request Count**
   - **S3 Bucket Requests**

### Step 2: Set Up CloudWatch Alarms
1. **CloudWatch** > **Alarms** > **Create alarm**
2. Create alarms for:
   - High CPU usage (>80%)
   - High database connections (>80% of max)
   - High error rates (>5% 5xx errors)
   - Low disk space (<20%)

### Step 3: Configure SNS for Notifications
1. Navigate to **SNS** > **Topics** > **Create topic**
2. Name: `magic-mirror-alerts`
3. Create subscription with your email
4. Link to CloudWatch alarms

---

## Security Groups Configuration

### Update Database Security Group
1. Navigate to **EC2** > **Security Groups**
2. Find `magic-mirror-db-sg`
3. **Inbound rules** > **Edit inbound rules**
4. Update MySQL rule source to `magic-mirror-web-sg`

### Update Web Server Security Group
Add database access:
1. Find `magic-mirror-web-sg`
2. **Outbound rules** > **Edit outbound rules**
3. Add rule:
   - Type: **MySQL/Aurora**
   - Port: **3306**
   - Destination: `magic-mirror-db-sg`

---

## SSL Certificate Setup

### Step 1: Request SSL Certificate
1. Navigate to **Certificate Manager** > **Request certificate**
2. Certificate type: **Request a public certificate**
3. Domain names:
   - `api.yourdomain.com`
   - `*.yourdomain.com` (wildcard)
4. Validation method: **DNS validation**
5. Click **Request**

### Step 2: Validate Certificate
1. Expand certificate details
2. Click **Create record in Route 53** (if using Route 53)
3. Or add DNS records manually to your DNS provider

### Step 3: Add HTTPS Listener to ALB
1. Navigate to **EC2** > **Load Balancers**
2. Select your ALB > **Listeners**
3. **Add listener**:
   - Protocol: **HTTPS**
   - Port: **443**
   - SSL certificate: Select your certificate
   - Default action: Forward to `fashion-insight-tg`

---

## Elastic Beanstalk Alternative

If you prefer using Elastic Beanstalk instead of manual EC2 setup:

### Step 1: Create Elastic Beanstalk Application
1. Navigate to **Elastic Beanstalk** > **Create application**
2. Configuration:
   - Application name: `magic-mirror-app`
   - Platform: **PHP**
   - Platform version: **PHP 8.2**
   - Application code: **Sample application** (initially)
   - Configuration presets: **High availability**

### Step 2: Configure Environment
1. **Configure more options**
2. **Software** > **Edit**:
   - Environment properties:
     - `DB_HOST`: RDS endpoint
     - `DB_DATABASE`: `magic_mirror_app`
     - `DB_USERNAME`: `admin`
     - `DB_PASSWORD`: Your DB password
     - `AWS_BUCKET`: Your S3 bucket name
     - `REDIS_HOST`: ElastiCache endpoint

### Step 3: Deploy Application
```bash
# In your backend directory
eb init
eb create production-env
eb deploy
```

---

## Final Configuration

### Step 1: Configure Domain DNS
1. Navigate to **Route 53** > **Hosted zones**
2. Create hosted zone for your domain
3. Add A record:
   - Name: `api`
   - Type: **A**
   - Alias: **Yes**
   - Alias target: Your ALB

### Step 2: Test Deployment
```bash
# Test basic connectivity
curl -I https://api.yourdomain.com

# Test health endpoint
curl https://api.yourdomain.com/api/health

# Test database connection
curl https://api.yourdomain.com/api/status
```

### Step 3: Configure Application Environment
Create `.env.production` file on your EC2 instance:
```bash
# SSH into your instance
ssh -i magic-mirror-key.pem ec2-user@[PUBLIC-IP]

# Navigate to application directory
cd /var/www/html/magic-mirror-app

# Create environment file
sudo nano .env.production
```

Add environment variables:
```bash
APP_NAME="Magic Mirror App"
APP_ENV=production
APP_DEBUG=false
APP_URL=https://api.yourdomain.com
APP_KEY=base64:your-generated-key

DB_CONNECTION=mysql
DB_HOST=your-rds-endpoint.amazonaws.com
DB_PORT=3306
DB_DATABASE=magic_mirror_app
DB_USERNAME=admin
DB_PASSWORD=your-db-password

AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=your-s3-bucket-name

REDIS_HOST=your-redis-endpoint.amazonaws.com
REDIS_PORT=6379

CACHE_DRIVER=redis
SESSION_DRIVER=redis
QUEUE_CONNECTION=redis
```

### Step 4: Deploy Application Code
```bash
# Clone repository
git clone https://github.com/yourusername/magic-mirror-app.git
cd magic-mirror-app/backend

# Install dependencies
composer install --optimize-autoloader --no-dev

# Set up Laravel
php artisan key:generate --env=production
php artisan config:cache --env=production
php artisan route:cache --env=production
php artisan view:cache --env=production

# Run migrations
php artisan migrate --env=production --force

# Set permissions
sudo chown -R ec2-user:nginx storage/
sudo chmod -R 775 storage/
```

---

## Cost Optimization Tips

### 1. Use Reserved Instances
- Reserve EC2 instances for 1-3 years for significant savings
- Consider Savings Plans for flexible usage

### 2. Right-size Resources
- Monitor CloudWatch metrics
- Scale down during low-traffic periods
- Use auto-scaling groups

### 3. Storage Optimization
- Use S3 Intelligent Tiering
- Set up lifecycle policies for old data
- Use EBS gp3 instead of gp2

### 4. Database Optimization
- Use RDS Reserved Instances
- Consider Aurora Serverless for variable workloads
- Enable automated backups with appropriate retention

---

## Security Best Practices

### 1. Network Security
- Use VPC with private subnets for databases
- Implement security groups with least privilege
- Enable VPC Flow Logs

### 2. Application Security
- Use IAM roles instead of hardcoded credentials
- Enable CloudTrail for API logging
- Regular security updates

### 3. Data Protection
- Enable encryption at rest and in transit
- Use AWS KMS for key management
- Regular database backups

---

## Troubleshooting Common Issues

### EC2 Connection Issues
```bash
# Check security groups
aws ec2 describe-security-groups --group-ids sg-xxxxxxxxx

# Check instance status
aws ec2 describe-instances --instance-ids i-xxxxxxxxx
```

### Database Connection Issues
```bash
# Test from EC2 instance
mysql -h your-rds-endpoint.amazonaws.com -u admin -p

# Check security group rules
aws ec2 describe-security-groups --group-ids sg-xxxxxxxxx
```

### Load Balancer Issues
```bash
# Check target health
aws elbv2 describe-target-health --target-group-arn arn:aws:elasticloadbalancing:...

# Check load balancer status
aws elbv2 describe-load-balancers --load-balancer-arns arn:aws:elasticloadbalancing:...
```

---

## Monitoring and Maintenance

### Daily Tasks
- Check CloudWatch alarms
- Monitor application logs
- Review security alerts

### Weekly Tasks
- Update security patches
- Review cost reports
- Check backup status

### Monthly Tasks
- Security audit
- Performance optimization
- Cost optimization review

---

## Additional Resources

- [AWS Well-Architected Framework](https://aws.amazon.com/architecture/well-architected/)
- [AWS Security Best Practices](https://aws.amazon.com/security/security-resources/)
- [AWS Cost Optimization](https://aws.amazon.com/aws-cost-management/)
- [Laravel on AWS](https://aws.amazon.com/getting-started/hands-on/deploy-php-application/)

---

*Last updated: July 2025*
*This guide is specific to the Magic Mirror app deployment*
