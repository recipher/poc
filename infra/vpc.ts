// The deployed stage's private network (ADR 0011), which Worker, Account,
// Home, Settings and Service join to reach their Aurora clusters, with their
// subscribers. The Shell and Access stay out. None under `sst dev`, where the
// databases are local.

/**
 * The AWS account's default VPC. The account's policy denies
 * `ec2:CreateVpc`, so stages build their private network inside it rather
 * than creating a VPC. Never the account's other VPC, which isn't ours.
 */
const defaultVpcId = "vpc-07e3c9f0c6dee8d41";

/**
 * Each deployed stage's two private subnets, one per AZ in `zones`. Above the
 * default VPC's own subnets (172.31.0.0/20 to 172.31.48.0/20), and never
 * overlapping each other.
 */
const privateSubnetCidrs: Record<string, [string, string]> = {
  qa: ["172.31.64.0/24", "172.31.65.0/24"],
  production: ["172.31.72.0/24", "172.31.73.0/24"],
};

/** The private subnets' AZs. The NAT instance sits in the first. */
const zones = ["eu-west-2a", "eu-west-2b"] as const;

/** The account that publishes fck-nat's AMIs, which include the SSM agent. */
const fckNatOwner = "568608671756";

function declare() {
  const cidrs = privateSubnetCidrs[$app.stage];
  if (!cidrs) {
    throw new Error(
      `No private subnet CIDRs for stage "${$app.stage}". Add two unused /24s to \`privateSubnetCidrs\` in infra/vpc.ts.`,
    );
  }
  const prefix = `${$app.name}-${$app.stage}`;

  const privateSubnets = zones.map(
    (zone, i) =>
      new aws.ec2.Subnet(`PrivateSubnet${i + 1}`, {
        vpcId: defaultVpcId,
        availabilityZone: zone,
        cidrBlock: cidrs[i],
        tags: { Name: `${prefix}-private-${zone}` },
      }),
  );

  // One fck-nat `t4g.nano`, a few dollars a month with its public IP, against
  // about $35 for a managed NAT gateway. It gives the Apps' servers their
  // route to Auth0. Single-AZ: if it or its AZ fails, the servers lose Auth0,
  // which is acceptable off production. Revisit before production goes live.
  const natSecurityGroup = new aws.ec2.SecurityGroup("NatSecurityGroup", {
    vpcId: defaultVpcId,
    description: `${prefix} NAT instance`,
    ingress: [{ protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: cidrs }],
    egress: [
      { protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] },
    ],
    tags: { Name: `${prefix}-nat` },
  });

  // Session Manager, for reaching the clusters through the NAT instance.
  const natRole = new aws.iam.Role("NatRole", {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
      Service: "ec2.amazonaws.com",
    }),
  });
  new aws.iam.RolePolicyAttachment("NatRoleSsm", {
    role: natRole.name,
    policyArn: "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
  });
  const natInstanceProfile = new aws.iam.InstanceProfile("NatInstanceProfile", {
    role: natRole.name,
  });

  const ami = aws.ec2.getAmiOutput({
    owners: [fckNatOwner],
    mostRecent: true,
    filters: [
      { name: "name", values: ["fck-nat-al2023-*-arm64-ebs"] },
      { name: "architecture", values: ["arm64"] },
    ],
  });

  const publicSubnet = aws.ec2.getSubnetOutput({
    vpcId: defaultVpcId,
    availabilityZone: zones[0],
    defaultForAz: true,
  });

  const nat = new aws.ec2.Instance(
    "NatInstance",
    {
      instanceType: "t4g.nano",
      ami: ami.id,
      subnetId: publicSubnet.id,
      associatePublicIpAddress: true,
      sourceDestCheck: false,
      vpcSecurityGroupIds: [natSecurityGroup.id],
      iamInstanceProfile: natInstanceProfile.name,
      // The organisation's service control policy denies launching an
      // instance with an unencrypted volume.
      rootBlockDevice: { encrypted: true },
      tags: { Name: `${prefix}-nat` },
      volumeTags: { Name: `${prefix}-nat` },
    },
    // A newer fck-nat release doesn't replace the running instance.
    { ignoreChanges: ["ami"] },
  );

  // One route table for both private subnets, never the default VPC's main.
  const routeTable = new aws.ec2.RouteTable("PrivateRouteTable", {
    vpcId: defaultVpcId,
    routes: [
      {
        cidrBlock: "0.0.0.0/0",
        networkInterfaceId: nat.primaryNetworkInterfaceId,
      },
    ],
    tags: { Name: `${prefix}-private` },
  });
  privateSubnets.forEach(
    (subnet, i) =>
      new aws.ec2.RouteTableAssociation(
        `PrivateRouteTableAssociation${i + 1}`,
        {
          subnetId: subnet.id,
          routeTableId: routeTable.id,
        },
      ),
  );

  // The sign-out record's DynamoDB traffic stays off the NAT, at no charge.
  new aws.ec2.VpcEndpoint("DynamoEndpoint", {
    vpcId: defaultVpcId,
    serviceName: $interpolate`com.amazonaws.${aws.getRegionOutput().region}.dynamodb`,
    vpcEndpointType: "Gateway",
    routeTableIds: [routeTable.id],
    tags: { Name: `${prefix}-dynamodb` },
  });

  // Files' traffic to its bucket (ADR 0112) stays off the NAT too, at no
  // charge, as does all else sent to S3 in this region.
  new aws.ec2.VpcEndpoint("S3Endpoint", {
    vpcId: defaultVpcId,
    serviceName: $interpolate`com.amazonaws.${aws.getRegionOutput().region}.s3`,
    vpcEndpointType: "Gateway",
    routeTableIds: [routeTable.id],
    tags: { Name: `${prefix}-s3` },
  });

  // The clusters, migrators and App servers: Postgres from each other, and
  // from the NAT instance for Session Manager port forwarding.
  const securityGroup = new aws.ec2.SecurityGroup("StageSecurityGroup", {
    vpcId: defaultVpcId,
    description: `${prefix} databases and App servers`,
    ingress: [
      { protocol: "tcp", fromPort: 5432, toPort: 5432, self: true },
      {
        protocol: "tcp",
        fromPort: 5432,
        toPort: 5432,
        securityGroups: [natSecurityGroup.id],
      },
    ],
    egress: [
      { protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] },
    ],
    tags: { Name: `${prefix}-stage` },
  });

  return {
    network: {
      privateSubnets: privateSubnets.map((subnet) => subnet.id),
      securityGroups: [securityGroup.id],
    },
    // What `infra/platform.ts` publishes for External Apps (ADR 0026), which
    // join the subnets behind their own group, never `StageSecurityGroup`.
    shared: {
      vpcId: defaultVpcId,
      privateSubnetIds: privateSubnets.map((subnet) => subnet.id),
      natSecurityGroupId: natSecurityGroup.id,
    },
  };
}

const declared = $dev ? undefined : declare();

/** What joins the stage's private network. */
export type Network = ReturnType<typeof declare>["network"];

/**
 * The stage's private subnets and security group, or `undefined` under `sst
 * dev`. An `sst.aws.Function` or `sst.aws.React` takes it as `vpc`.
 */
export const network = declared?.network;

/**
 * The VPC, the private subnets and the NAT instance's security group, for
 * External Apps (ADR 0026), or `undefined` under `sst dev`.
 */
export const sharedNetwork = declared?.shared;
